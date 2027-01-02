import type { RequestInfo, TelemetryEvent } from "@localidad/api-sdk";
import { onCLS, onINP, onLCP, onTTFB, type Metric } from "web-vitals";

type Draft = Omit<TelemetryEvent, "occurred_at">;

/**
 * Junta los eventos y los envía sin bloquear la página. Los envíos nunca lanzan
 * errores: perder telemetría es preferible a afectar al cliente.
 */
export class Telemetry {
  private queue: TelemetryEvent[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly url: string;
  /** Carpeta de cada microfrontend, para atribuirle sus errores de JavaScript. */
  private readonly origins = new Map<string, string>();

  constructor(
    apiUrl: string,
    private readonly app: string,
    tenantId?: string,
  ) {
    this.url = `${apiUrl}/api/telemetry${tenantId ? `?tenant=${encodeURIComponent(tenantId)}` : ""}`;
  }

  registerOrigin(url: string, module: string) {
    this.origins.set(new URL(".", url).href, module);
  }

  track(event: Draft) {
    this.queue.push({ ...event, occurred_at: new Date().toISOString() });
    if (this.queue.length >= 50) this.flush();
    else this.timer ??= setTimeout(() => this.flush(), 2000);
  }

  /** Para ApiClient: una petición del navegador es el primer tramo de su traza. */
  request(module: string, r: RequestInfo) {
    this.track({
      kind: "request",
      module,
      trace_id: r.traceId,
      message: `${r.method} ${r.path}`,
      duration_ms: r.durationMs,
      http_status: r.status,
      // Sin respuesta es el internet de la persona, o que cerró la página: no es una falla nuestra.
      level: r.status >= 500 ? "error" : r.status === 0 || r.status >= 400 ? "warning" : "info",
    });
  }

  error(error: unknown, module = this.app, payload: Record<string, unknown> = {}) {
    const e = error instanceof Error ? error : new Error(String(error));
    this.track({
      kind: "js_error",
      module,
      level: "error",
      message: `${e.name}: ${e.message}`.slice(0, 500),
      payload: { ...payload, stack: e.stack?.slice(0, 3000), page: location.pathname },
    });
  }

  remoteLoaded(module: string, durationMs: number) {
    this.track({
      kind: "mf_load",
      module,
      level: "info",
      message: `Cargó ${module}`,
      duration_ms: durationMs,
    });
  }

  remoteFailed(module: string, error: unknown) {
    this.track({
      kind: "mf_load_error",
      module,
      level: "error",
      message:
        `No cargó ${module}: ${error instanceof Error ? error.message : String(error)}`.slice(
          0,
          500,
        ),
    });
  }

  /** Escucha errores globales y Core Web Vitals. Llamar una vez por página. */
  start() {
    addEventListener("error", (e) => {
      if (e.error) this.error(e.error, this.moduleOf(e.error, e.filename));
    });
    addEventListener("unhandledrejection", (e) => this.error(e.reason, this.moduleOf(e.reason)));
    // En celulares, "hidden" es el último aviso confiable antes de cerrar.
    addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") this.flush();
    });
    const vital = (m: Metric) =>
      this.track({
        kind: "web_vital",
        module: this.app,
        level: m.rating === "poor" ? "warning" : "info",
        message: m.name,
        payload: { value: m.value, rating: m.rating },
      });
    onLCP(vital);
    onCLS(vital);
    onINP(vital);
    onTTFB(vital);
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const events = this.queue.splice(0, 100);
    if (events.length === 0) return;
    // text/plain evita la consulta previa de CORS, que sendBeacon no espera al
    // cerrar la página.
    const body = new Blob([JSON.stringify(events)], { type: "text/plain" });
    if (!navigator.sendBeacon?.(this.url, body)) {
      void fetch(this.url, { method: "POST", body, keepalive: true }).catch(() => {});
    }
    if (this.queue.length > 0) this.flush();
  }

  private moduleOf(error: unknown, file = "") {
    const text = `${file}\n${error instanceof Error ? error.stack : ""}`;
    for (const [origin, module] of this.origins) if (text.includes(origin)) return module;
    return this.app;
  }
}
