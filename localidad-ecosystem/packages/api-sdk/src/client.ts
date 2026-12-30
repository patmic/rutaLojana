import type { paths } from "./schema";

type Method = "get" | "post" | "put" | "delete";
type Operation<P extends keyof paths, M extends Method> = paths[P][M];
type PathsWith<M extends Method> = {
  [P in keyof paths]: Operation<P, M> extends { responses: unknown } ? P : never;
}[keyof paths];
type JsonOf<R> = R extends { content: { "application/json": infer T } } ? T : never;
type Success<O> = O extends { responses: infer R }
  ? { [K in keyof R]: K extends 200 | 201 | 202 ? JsonOf<R[K]> : never }[keyof R]
  : never;
type Body<O> = O extends { requestBody: { content: { "application/json": infer B } } }
  ? B
  : undefined;

export interface CallOptions {
  /** Reemplazan las llaves de la ruta: { tenant: "el-fogon" }. */
  params?: Record<string, string>;
  query?: Record<string, string>;
}

export interface RequestInfo {
  traceId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
}

export interface ClientOptions {
  baseUrl: string;
  tenantId?: string;
  /** Se consulta en cada petición, así siempre viaja el token vigente. */
  getToken?: () => string | null | Promise<string | null>;
  /** Pide otro token después de un 401. Devuelve false si no fue posible. */
  onUnauthorized?: () => boolean | Promise<boolean>;
  onRequest?: (info: RequestInfo) => void;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly traceId: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Un wifi que dice estar conectado y no lo está deja la petición colgada. Pasado esto se
 * trata como un corte: quien espera puede volver a intentar.
 */
const PATIENCE = 20_000;
const PATIENCE_UPLOAD = 120_000;

/**
 * Algo que se quiso cambiar ya no está como se veía: otra persona lo movió, o ya no existe.
 * Las pantallas con listas lo escuchan y vuelven a pedirlas.
 */
export const STALE_EVENT = "rl:desfasado";

/** 16 bytes en hexadecimal: el mismo formato de trace-id de OpenTelemetry. */
export function newTraceId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/** Agrega Authorization, X-Tenant-ID y X-Trace-ID a cada petición. */
export class ApiClient {
  constructor(private readonly options: ClientOptions) {}

  get<P extends PathsWith<"get">>(path: P, o?: CallOptions) {
    return this.json<Success<Operation<P, "get">>>("GET", path, undefined, o);
  }
  post<P extends PathsWith<"post">>(path: P, body: Body<Operation<P, "post">>, o?: CallOptions) {
    return this.json<Success<Operation<P, "post">>>("POST", path, body, o);
  }
  put<P extends PathsWith<"put">>(path: P, body: Body<Operation<P, "put">>, o?: CallOptions) {
    return this.json<Success<Operation<P, "put">>>("PUT", path, body, o);
  }
  async delete<P extends PathsWith<"delete">>(path: P, o?: CallOptions) {
    await this.send("DELETE", path, {}, o);
  }
  async getBlob<P extends PathsWith<"get">>(path: P, o?: CallOptions) {
    return (await this.send("GET", path, {}, o)).blob();
  }
  async upload<P extends PathsWith<"put">>(path: P, file: Blob, o?: CallOptions) {
    await this.send("PUT", path, { body: file, headers: { "Content-Type": file.type } }, o);
  }
  /** Sube un archivo y devuelve sus datos. */
  async uploadNew<P extends PathsWith<"post">>(path: P, file: Blob, o?: CallOptions) {
    const headers = { "Content-Type": file.type || "application/octet-stream" };
    const res = await this.send("POST", path, { body: file, headers }, o);
    return (await res.json()) as Success<Operation<P, "post">>;
  }

  /**
   * Eventos en vivo. Usa fetch porque EventSource no permite encabezados. Se
   * reconecta solo y avisa con onStatus. Devuelve la función que lo cierra.
   */
  stream<P extends PathsWith<"get">>(
    path: P,
    onEvent: (event: string, data: unknown) => void,
    onStatus?: (connected: boolean) => void,
  ) {
    const ctl = new AbortController();
    const run = async () => {
      let wait = 1000;
      while (!ctl.signal.aborted) {
        try {
          const res = await this.send("GET", path, { signal: ctl.signal }, undefined, false);
          onStatus?.(true);
          wait = 1000;
          await readEvents(res, onEvent);
        } catch (e) {
          // Sin permiso o módulo apagado: insistir no cambia nada.
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) break;
        }
        if (ctl.signal.aborted) return;
        onStatus?.(false);
        await new Promise((r) => setTimeout(r, wait));
        wait = Math.min(wait * 2, 15000);
      }
    };
    void run().finally(() => onStatus?.(false));
    return () => ctl.abort();
  }

  private async json<T>(method: string, path: string, body: unknown, o?: CallOptions): Promise<T> {
    const init: RequestInit =
      body === undefined
        ? {}
        : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } };
    const res = await this.send(method, path, init, o);
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  private async send(
    method: string,
    template: string,
    init: RequestInit,
    o: CallOptions = {},
    measure = true,
    retry = true,
  ): Promise<Response> {
    const { baseUrl, tenantId, getToken, onUnauthorized, onRequest } = this.options;
    const path = template.replace(/\{(\w+)\}/g, (_, k: string) =>
      encodeURIComponent(o.params?.[k] ?? ""),
    );
    const query = o.query ? `?${new URLSearchParams(o.query)}` : "";
    const traceId = newTraceId();
    const headers = new Headers(init.headers);
    headers.set("X-Trace-ID", traceId);
    if (tenantId) headers.set("X-Tenant-ID", tenantId);
    const token = await getToken?.();
    if (token) headers.set("Authorization", `Bearer ${token}`);

    const start = performance.now();
    const report = (status: number) => {
      if (measure) {
        onRequest?.({ traceId, method, path, status, durationMs: performance.now() - start });
      }
    };
    let res: Response;
    try {
      const limit = init.body instanceof Blob ? PATIENCE_UPLOAD : PATIENCE;
      const signal = init.signal ?? AbortSignal.timeout(limit);
      res = await fetch(baseUrl + path + query, { ...init, signal, method, headers });
    } catch (e) {
      if (init.signal?.aborted) throw e;
      report(0);
      throw new ApiError(
        0,
        "network",
        "No hay conexión con el servidor. Revisa tu internet.",
        traceId,
      );
    }
    report(res.status);
    if (res.ok) return res;
    if (res.status === 401 && retry && token && (await onUnauthorized?.())) {
      return this.send(method, template, init, o, measure, false);
    }
    const data = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
    // Contestó el intermediario y no el servicio: no se sabe si el cambio llegó a hacerse.
    if (!data && res.status >= 502 && res.status <= 504)
      throw new ApiError(
        0,
        "unavailable",
        "El servidor no responde por ahora. Espera un momento y toca otra vez.",
        traceId,
      );
    if (method !== "GET" && (res.status === 404 || res.status === 409))
      dispatchEvent(new CustomEvent(STALE_EVENT, { detail: res.status }));
    throw new ApiError(
      res.status,
      data?.code ?? "unknown",
      data?.message ?? "Ocurrió un error inesperado.",
      traceId,
    );
  }
}

/**
 * El servidor da señales de vida aunque no pase nada. Si calla más que esto, la conexión
 * murió sin avisar: pasa cuando se va el wifi, y el navegador puede tardar minutos en notarlo.
 */
const SILENCE = 40_000;

async function readEvents(res: Response, onEvent: (event: string, data: unknown) => void) {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const silent = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("sin señal")), SILENCE);
    });
    const { value, done } = await Promise.race([reader.read(), silent])
      .catch((e: unknown) => {
        void reader.cancel().catch(() => {});
        throw e;
      })
      .finally(() => clearTimeout(timer));
    if (done) return;
    buffer += value;
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop()!;
    for (const block of blocks) {
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (event && data) onEvent(event, JSON.parse(data));
    }
  }
}
