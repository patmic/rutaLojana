import { expect, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

export const TENANT = "tamal-lojano";
const APP = process.env.APP_URL ?? "http://localhost:4000";

// ---- La API, para hacer de los demás: la cocina, otro mesero, otro cliente ------------------

interface Call {
  token?: string;
  body?: unknown;
}
export class Rejected extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = any>(method: string, path: string, { token, body }: Call = {}) {
  for (let tries = 0; ; tries++) {
    const res = await fetch(APP + path, {
      method,
      headers: {
        "X-Tenant-ID": TENANT,
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => null);
    if (res.ok) return data as T;
    // El límite de intentos protege las contraseñas: aquí solo hay que esperar.
    if (data?.code !== "rate_limited" || tries > 5)
      throw new Rejected(
        res.status,
        data?.code,
        `${method} ${path}: ${res.status} ${data?.message}`,
      );
    await new Promise((r) => setTimeout(r, 6500));
  }
}

export type Job = "salon" | "cocina" | "recepcion" | "despacho" | "varios" | "admin";
const sessions = new Map<Job, Promise<any>>();
/** Entra con una cuenta de demostración. La sesión se comparte dentro del archivo. */
export const staff = (job: Job) => {
  if (!sessions.has(job))
    sessions.set(job, api("POST", "/api/auth/demo", { body: { email: `${job}@${TENANT}.test` } }));
  return sessions.get(job)!;
};
export const token = async (job: Job) => (await staff(job)).access_token as string;

export interface Dish {
  product_id: string;
  name: string;
  price: number;
  options: { name: string; required: boolean; choices: { name: string }[] }[];
}
export async function dishes(location?: string): Promise<Dish[]> {
  const t = await token("salon");
  const menu = await api<{ products: Dish[] }[]>(
    "GET",
    `/api/catalog/menu${location ? `?location=${location}` : ""}`,
    { token: t },
  );
  return menu.flatMap((c) => c.products).filter((p) => p.price !== null);
}
export async function item(name: string, quantity = 1, note = "") {
  const dish = (await dishes()).find((d) => d.name.startsWith(name));
  if (!dish) throw new Error(`No hay ${name} en la carta de prueba`);
  return {
    product_id: dish.product_id,
    quantity,
    note,
    options: dish.options
      .filter((o) => o.required)
      .map((o) => ({ group: o.name, choice: o.choices[0]!.name })),
  };
}

export interface Placed {
  order_id: string;
  order_number: number;
  status: string;
  kitchen_status: string;
  customer_name: string;
  total: number;
  payment_method: string | null;
  still_seated: boolean;
  items: { item_id: number; name: string; quantity: number }[];
}
/** Pedido que toma el mesero: nace confirmado y en la cocina. */
export const place = async (who: string, items: unknown[], extra: object = {}): Promise<Placed> =>
  api("POST", "/api/orders", {
    token: await token("salon"),
    body: { notes: "", mode: "pickup", customer_name: who, items, ...extra },
  });
export const orders = async (): Promise<Placed[]> =>
  api("GET", "/api/orders", { token: await token("salon") });
export const orderOf = async (who: string) =>
  (await orders()).filter((o) => o.customer_name === who);
export const kitchen = async (id: string, kitchen_status: string) =>
  api("PUT", `/api/orders/${id}/kitchen`, {
    token: await token("cocina"),
    body: { kitchen_status },
  });
export const status = async (id: string, to: string, extra: object = {}) =>
  api("PUT", `/api/orders/${id}/status`, {
    token: await token("salon"),
    body: {
      status: to,
      ...(to === "cancelled" && { cancel_reason: "Recorrido de prueba" }),
      ...extra,
    },
  });

/** Deja cerrado lo que creó un recorrido: por el nombre con el que lo hizo. */
export async function sweep(...names: string[]) {
  const mine = (await orders()).filter((o) => names.some((n) => o.customer_name.startsWith(n)));
  for (const o of mine)
    if (!["paid", "cancelled"].includes(o.status))
      await status(o.order_id, "cancelled").catch(() => {});
  await left(mine.filter((o) => o.still_seated).map((o) => o.order_id));
}
/** Dejan la mesa. */
export const left = async (order_ids: string[]) =>
  order_ids.length &&
  (await api("POST", "/api/orders/left", {
    token: await token("salon"),
    body: { order_ids, left: true },
  }));

/** Un nombre que no se repite entre corridas: así se reconoce lo propio. */
export const unique = (name: string) => `${name} ${randomUUID().slice(0, 4)}`;

// ---- El panel -------------------------------------------------------------------------------

/** Abre el panel ya con la sesión puesta, como un celular donde se eligió no pedir la clave. */
export async function enter(
  page: Page,
  job: Job,
  section = "",
  place: string | null = "principal",
) {
  const s = await staff(job);
  await page.addInitScript(
    ([session, tenant, at, email]) => {
      if (localStorage.getItem("recorrido")) return;
      localStorage.setItem("recorrido", "1");
      localStorage.setItem("rl:admin", session!);
      if (at) {
        localStorage.setItem(`rl:panel-local:${tenant}`, JSON.stringify(at));
        const day = new Date(Date.now() - 5 * 3_600_000).toLocaleDateString("en-CA", {
          timeZone: "America/Guayaquil",
        });
        localStorage.setItem(`rl:panel-dia:${tenant}:${email}`, JSON.stringify(day));
      }
    },
    [
      JSON.stringify({ ...s, expires: Date.now() + (s.expires_in - 30) * 1000 }),
      TENANT,
      place,
      s.email,
    ] as const,
  );
  await page.goto(`/admin#/n/${TENANT}/${section}`);
  await expect(page.getByRole("navigation", { name: "Secciones" }).last()).toBeVisible();
  await settled(page);
}
export const settled = (page: Page) =>
  expect(page.locator(".animate-pulse")).toHaveCount(0, { timeout: 15_000 });
/** La hoja que está encima. */
export const sheet = (page: Page) => page.locator("dialog[open]").last();
export const tile = (page: Page, table: string) =>
  page.getByRole("button", { name: new RegExp(`^${table}(?!\\d)`) }).first();

// ---- El cliente --------------------------------------------------------------------------------

/** Llega con el código QR de su mesa, o sin mesa. */
export async function visit(page: Page, table?: string) {
  await page.goto(`/n/${TENANT}${table ? `?mesa=${encodeURIComponent(table)}` : ""}`);
  await expect(
    page.locator("[data-mfe=mfe-catalog] button[aria-label^='Agregar']").first(),
  ).toBeVisible();
}
/** Otra persona, en su propio teléfono. */
export async function phone(browser: Browser) {
  const context = await browser.newContext();
  return context.newPage();
}

// ---- Lo que falla --------------------------------------------------------------------------------

/**
 * Corta una petición. "antes": nunca llega al servidor. "después": el servidor la hizo, pero
 * la respuesta se pierde, que es cuando la gente repite y duplica.
 */
export async function cutOnce(
  page: Page,
  method: string,
  path: RegExp,
  when: "antes" | "después",
  /** Lo que tarda en notarse el corte, en milisegundos. */
  wait = 0,
) {
  let done = false;
  await page.route(path, async (route) => {
    if (done || route.request().method() !== method) return route.fallback();
    done = true;
    if (when === "después") await route.fetch();
    await new Promise((r) => setTimeout(r, wait));
    await route.abort("internetdisconnected");
  });
  return () => done;
}
/** El servidor contesta mal una vez. */
export async function failOnce(page: Page, method: string, path: RegExp, code: number, body = "") {
  let done = false;
  await page.route(path, async (route) => {
    if (done || route.request().method() !== method) return route.fallback();
    done = true;
    await route.fulfill({
      status: code,
      body,
      contentType: body ? "application/json" : "text/html",
    });
  });
}

/** El primer día desde mañana con turnos libres: un domingo cerrado no detiene el recorrido. */
export async function openDay(token: string) {
  for (let plus = 1; plus <= 7; plus++) {
    const day = new Date(Date.now() + plus * 86_400_000).toLocaleDateString("en-CA", {
      timeZone: "America/Guayaquil",
    });
    const free = await api("GET", `/api/reservations/availability?date=${day}`, { token });
    if (free.slots.some((s: { available: number }) => s.available >= 2)) return day;
  }
  throw new Error("El negocio de prueba no tiene turnos libres en los próximos siete días");
}
