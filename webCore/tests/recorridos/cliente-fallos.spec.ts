import { expect, test, type Page } from "@playwright/test";
import { api, cutOnce, failOnce, kitchen, orderOf, status, sweep, unique, visit } from "./ayuda";
import {
  agregar,
  cantidad,
  confirmar,
  cuenta,
  entrar,
  enviar,
  estado,
  limpiar,
  misReservas,
  siEnviar,
  verPedido,
  type Cuenta,
} from "./cuenta";

// Lo que se rompe mientras un cliente pide o reserva. Este archivo usa la Mesa 6.

const MESA = "Mesa 6";
const POST = /\/api\/orders$/;
const CUT = "Se cortó el internet y no sabemos si llegó. Toca otra vez: no se va a repetir.";
const names: string[] = [];
const who = (name: string) => {
  const n = unique(name);
  names.push(n);
  return n;
};
test.afterEach(() => sweep(...names));
test.afterAll(() => sweep(...names));

const count = async (name: string) => (await orderOf(name)).length;
/** Sin internet tampoco llegan los avisos en vivo. */
const noLive = (page: Page) =>
  page.route(/\/api\/orders\/stream/, (r) => r.abort("internetdisconnected"));

/** Un Tigrillo en el carrito y la pregunta final a la vista. */
async function armed(page: Page, name: string) {
  await visit(page, MESA);
  await agregar(page, "Tigrillo");
  await verPedido(page);
  await confirmar(page, name);
}

/** El servidor lo recibió, pero la respuesta se perdió. */
async function sentBlind(page: Page, name: string) {
  await noLive(page);
  await armed(page, name);
  const cut = await cutOnce(page, "POST", POST, "después");
  await siEnviar(page).tap();
  await expect(page.getByText(CUT)).toBeVisible();
  expect(cut()).toBe(true);
  expect(await count(name)).toBe(1);
}

test("se corta el internet antes de que salga: conserva todo y entra uno solo", async ({
  page,
}) => {
  const name = who("Iris");
  await noLive(page);
  await armed(page, name);
  await cutOnce(page, "POST", POST, "antes");
  await siEnviar(page).tap();
  await expect(page.getByText(CUT)).toBeVisible();
  await expect(page.getByLabel("¿A nombre de quién?")).toHaveValue(name);
  await expect(cantidad(page, "Tigrillo").getByRole("status")).toHaveText("1");
  expect(await count(name)).toBe(0);
  await siEnviar(page).tap();
  await expect(estado(page, "Enviado")).toBeVisible();
  expect(await count(name)).toBe(1);
});

test("se corta después de llegar y al tocar otra vez no se duplica", async ({ page }) => {
  const name = who("Juan");
  await sentBlind(page, name);
  await siEnviar(page).tap();
  await expect(estado(page, "Enviado")).toBeVisible();
  await expect(cantidad(page, "Tigrillo")).toHaveCount(0);
  expect(await count(name)).toBe(1);
});

test("se corta después de llegar, recarga y encuentra su pedido sin carrito", async ({ page }) => {
  const name = who("Karla");
  await sentBlind(page, name);
  await page.reload();
  await expect(estado(page, "Enviado")).toBeVisible();
  await expect(page.getByText(/sí llegó/)).toBeVisible();
  await expect(cantidad(page, "Tigrillo")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enviar mi pedido" })).toHaveCount(0);
  expect(await count(name)).toBe(1);
});

test("se corta después de llegar, agrega otro plato y se le explica sin duplicar", async ({
  page,
}) => {
  const name = who("Luis");
  await sentBlind(page, name);
  await page.getByRole("button", { name: "Cerrar", exact: true }).last().tap();
  await page.getByRole("button", { name: "Sí, salir" }).tap();
  await page.getByRole("button", { name: "Cerrar el pedido" }).tap();
  await agregar(page, "Humita");
  await verPedido(page);
  await confirmar(page, name);
  await siEnviar(page).tap();
  await expect(estado(page, "Enviado")).toBeVisible();
  expect(await count(name)).toBe(1);
  await expect(page.getByText(/sí había llegado/)).toBeVisible();
});

test("el servidor contesta 502 con una página: mensaje claro y repite sin duplicar", async ({
  page,
}) => {
  const name = who("Mara");
  await noLive(page);
  await armed(page, name);
  let done = false;
  await page.route(POST, async (route) => {
    if (done || route.request().method() !== "POST") return route.fallback();
    done = true;
    // El caso difícil: el pedido sí llegó y el intermediario contesta mal.
    await route.fetch();
    await route.fulfill({
      status: 502,
      contentType: "text/html",
      body: "<html><body><h1>502 Bad Gateway</h1></body></html>",
    });
  });
  await siEnviar(page).tap();
  await expect(page.getByText(CUT)).toBeVisible();
  await expect(page.getByText(/502|Bad Gateway|<html/)).toHaveCount(0);
  await siEnviar(page).tap();
  await expect(estado(page, "Enviado")).toBeVisible();
  expect(await count(name)).toBe(1);
});

test("el servidor contesta 500 al enviar y conserva el carrito", async ({ page }) => {
  const name = who("Nico");
  await armed(page, name);
  await failOnce(page, "POST", POST, 500);
  await siEnviar(page).tap();
  await expect(page.getByText("Ocurrió un error inesperado.")).toBeVisible();
  await expect(cantidad(page, "Tigrillo").getByRole("status")).toHaveText("1");
  expect(await count(name)).toBe(0);
  await siEnviar(page).tap();
  await expect(estado(page, "Enviado")).toBeVisible();
  expect(await count(name)).toBe(1);
});

test("el pedido ya no existe: al cancelar se le dice y la tarjeta desaparece", async ({ page }) => {
  const name = who("Olga");
  await noLive(page);
  await visit(page, MESA);
  await agregar(page, "Tigrillo");
  await verPedido(page);
  await enviar(page, name);
  await page.route(/\/api\/orders\/mine$/, (r) => r.fulfill({ json: [] }));
  await page.route(/\/api\/orders\/mine\/[^/]+\/cancel$/, (r) =>
    r.fulfill({
      status: 404,
      json: { code: "not_found", message: "No existe el registro solicitado." },
    }),
  );
  await page.getByRole("button", { name: "Cancelar pedido" }).tap();
  await expect(estado(page, "Enviado")).toHaveCount(0);
  await expect(page.getByText(/No existe|ya no existe/)).toBeVisible();
});

test("se corta al pedir las mesas: al decir que ya está ahí, se abren igual", async ({ page }) => {
  const cut = await cutOnce(page, "GET", /\/api\/orders\/tables/, "antes");
  await visit(page);
  await agregar(page, "Humita");
  await verPedido(page);
  await expect.poll(cut).toBe(true);
  await page.getByText("Servirme aquí").tap();
  await page.getByText("Sí, ya estoy aquí").tap();
  await expect(page.getByRole("button", { name: "Escanear el código de mi mesa" })).toBeVisible();
});

test("toca dos veces Sí, enviar pedido y sale uno solo", async ({ page }) => {
  const name = who("Pepe");
  await armed(page, name);
  const box = (await siEnviar(page).boundingBox())!;
  const point = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.touchscreen.tap(...point);
  await page.touchscreen.tap(...point);
  await expect(estado(page, "Enviado")).toBeVisible();
  expect(await count(name)).toBe(1);
});

test("se queda sin internet mirando su pedido y al volver ve el estado nuevo", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  const name = who("Quique");
  await visit(page, MESA);
  await agregar(page, "Tigrillo");
  await verPedido(page);
  await enviar(page, name);
  const [order] = await orderOf(name);
  await context.setOffline(true);
  await status(order!.order_id, "confirmed");
  await kitchen(order!.order_id, "preparing");
  await context.setOffline(false);
  // La app da por muerta una conexión muda a los 40 segundos.
  await expect(estado(page, "En la cocina")).toBeVisible({ timeout: 55_000 });
});

const expireGuest = (page: Page) =>
  page.evaluate(() => {
    const key = "rl:invitado:tamal-lojano";
    const guest = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...guest, access_token: "vencido" }));
  });

test("su sesión de invitado ya no vale al volver y puede pedir de nuevo", async ({ page }) => {
  const name = who("Rita");
  await visit(page, MESA);
  await agregar(page, "Tigrillo");
  await verPedido(page);
  await enviar(page, name);
  await expireGuest(page);
  await page.goto(`/n/tamal-lojano?mesa=${encodeURIComponent(MESA)}`);
  await agregar(page, "Humita");
  await verPedido(page);
  await enviar(page, name);
  expect(await count(name)).toBe(2);
});

test("la sesión de invitado vence justo al enviar y no se queda trabado", async ({ page }) => {
  const name = who("Saul");
  await armed(page, name);
  await siEnviar(page).tap();
  await expect(estado(page, "Enviado")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar el pedido" }).tap();
  await agregar(page, "Humita");
  await verPedido(page);
  await confirmar(page, name);
  // El servidor de verdad rechaza el token: se cambia en el camino, una sola vez.
  let done = false;
  await page.route(POST, async (route) => {
    const request = route.request();
    if (done || request.method() !== "POST") return route.fallback();
    done = true;
    await route.continue({ headers: { ...request.headers(), authorization: "Bearer vencido" } });
  });
  await siEnviar(page).tap();
  // Puede entrar solo o pedirle que toque otra vez; lo que no puede es quedarse sin salida.
  // Con otra sesión de invitado el primer pedido ya no es "suyo": solo se ve el nuevo.
  const sent = page.getByText("1 × Humita");
  const error = page.locator("dialog[open]").getByRole("alert");
  await expect(sent.or(error).first()).toBeVisible();
  if (!(await sent.isVisible())) await siEnviar(page).tap();
  await expect(sent).toBeVisible();
  expect(await count(name)).toBe(2);
});

async function bookUntilConfirm(page: Page, c: Cuenta, table: string | null) {
  await visit(page);
  await page
    .getByRole("navigation", { name: "Secciones" })
    .getByRole("link", { name: "Reservar" })
    .tap();
  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Guayaquil",
  });
  const label = new Date(`${tomorrow}T12:00:00-05:00`).toLocaleDateString("es-EC", {
    timeZone: "America/Guayaquil",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const spaces = await api<any[]>("GET", "/api/reservations/spaces", { token: c.token });
  const found = spaces
    .filter((a) => a.location_id === null)
    .flatMap((a) => a.tables)
    .find((t: any) => t.label === MESA);
  const day = await api<any>("GET", `/api/reservations/availability?date=${tomorrow}`, {
    token: c.token,
  });
  const slot = day.slots.find(
    (s: any) => s.available >= 2 && !s.taken_tables.includes(found.table_id),
  );
  await page.getByRole("button", { name: label, exact: true }).tap();
  await page.getByRole("button", { name: slot.starts_at.slice(11, 16), exact: true }).tap();
  if (table) {
    await page.getByRole("button", { name: new RegExp(`^${table}(?!\\d)`) }).tap();
    await page.getByRole("button", { name: `Quiero ${table}` }).tap();
  } else await page.getByRole("button", { name: "Cualquier mesa está bien" }).tap();
}

for (const table of [null, MESA])
  test(`se corta el internet al reservar ${table ? "una mesa elegida" : "cualquier mesa"} y al repetir queda una`, async ({
    page,
  }) => {
    const c = await cuenta(table ? "seis-mesa" : "seis", "Recorrido Mesa Seis");
    await limpiar(c);
    try {
      await bookUntilConfirm(page, c, table);
      await cutOnce(page, "POST", /\/api\/reservations$/, "después");
      const reserve = page.getByRole("button", { name: "Reservar mi mesa" });
      await reserve.tap();
      await entrar(page, c).catch(() => {});
      // Tras el fallo la app vuelve a mirar los cupos: se espera esa respuesta.
      const reread = page.waitForResponse(/\/api\/reservations\/availability/);
      await expect(page.getByText(CUT)).toBeVisible();
      await reread;
      await reserve.tap();
      await expect(page.getByRole("status").filter({ hasText: "Listo, te esperan" })).toBeVisible();
      const open = (await misReservas(c)).filter((r) =>
        ["pending", "confirmed"].includes(r.status),
      );
      expect(open).toHaveLength(1);
    } finally {
      await limpiar(c);
    }
  });

for (const [how, fail] of [
  ["el servidor falla", { status: 500, body: "" }],
  ["no hay internet", null],
] as const)
  test(`la carta no carga porque ${how}: puede reintentar`, async ({ page }) => {
    let broken = true;
    await page.route(/\/api\/catalog\/menu/, (route) => {
      if (!broken) return route.fallback();
      return fail ? route.fulfill(fail) : route.abort("internetdisconnected");
    });
    await page.goto(`/n/tamal-lojano?mesa=${encodeURIComponent(MESA)}`);
    const retry = page.getByRole("button", { name: "Reintentar" });
    await expect(retry).toBeVisible();
    await expect(
      page.getByText(fail ? "Ocurrió un error inesperado." : /No hay conexión/),
    ).toBeVisible();
    broken = false;
    await retry.tap();
    await expect(page.getByRole("button", { name: /^Agregar Tigrillo/ })).toBeVisible();
  });
