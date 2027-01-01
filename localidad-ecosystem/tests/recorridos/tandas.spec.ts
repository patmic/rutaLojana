import { expect, test, type Page } from "@playwright/test";
import { api, enter, item, orders, place, sheet, status, sweep, token, unique } from "./ayuda";
import { cuenta, entrar, limpiar } from "./cuenta";

// Cupones en papel: el negocio los imprime, alguien los recibe en la calle y terminan en la app.

const names: string[] = [];
const batches: string[] = [];
const BATCHES = "/api/orders/coupons/batches";
test.afterAll(async () => {
  await sweep(...names);
  for (const id of batches)
    await api("POST", `${BATCHES}/${id}/cancel`, { token: await token("admin") });
});

/** Una tanda de humitas con descuento, y sus códigos. */
async function batch(title: string, cards: number) {
  const humita = await item("Humita");
  const b = await api("POST", BATCHES, {
    token: await token("admin"),
    body: {
      title,
      ends_at: new Date(Date.now() + 3_600_000).toISOString(),
      cards,
      offers: [
        {
          tenant_id: "tamal-lojano",
          kind: "percentage",
          discount_value: 50,
          product_ids: [humita.product_id],
          product_name: "Humita",
          quantity: cards,
        },
      ],
    },
  });
  batches.push(b.batch_id);
  const list = await api<{ code: string }[]>("GET", `${BATCHES}/${b.batch_id}/cards`, {
    token: await token("admin"),
  });
  return list.map((c) => c.code);
}
const totalOf = async (id: string) => (await orders()).find((o) => o.order_id === id)!.total;
const charge = async (page: Page, name: string) => {
  const card = page.getByRole("article").filter({ hasText: name });
  await card.getByRole("button", { name: "Cobrar" }).tap();
  return sheet(page);
};

test("la gerencia arma una tanda desde su celular y la ve lista para imprimir", async ({
  page,
}) => {
  const title = unique("Tanda");
  await enter(page, "admin", "promociones");
  await page.getByRole("button", { name: "Tanda de cupones" }).tap();
  const s = sheet(page);
  await s.getByLabel("Nombre de la tanda").fill(title);
  const add = async (kind: string, dish: string, value: string | null, many: string) => {
    await s.getByLabel("¿Qué ofrece?").selectOption(kind);
    await s.getByLabel("¿En qué?").selectOption(dish);
    if (value) await s.getByLabel("Porcentaje", { exact: true }).fill(value);
    await s.getByLabel("¿Cuántos cupones?").fill(many);
    await s.getByRole("button", { name: "Agregar oferta" }).tap();
  };
  await add("percentage", "Humita", "20", "20");
  await expect(s.getByText("20 % menos en 1 Humita")).toBeVisible();
  await add("free", "Café de Loja", null, "10");
  await expect(s.getByText("Gratis: 1 Café de Loja")).toBeVisible();
  await expect(s.getByText("Salen 20 papeles")).toContainText("1 o 2 ofertas");
  // Toca fuera con las ofertas puestas: pregunta antes de borrarlas.
  await page.touchscreen.tap(195, 15);
  await page.getByRole("button", { name: "Seguir aquí" }).tap();
  await s.getByRole("button", { name: "Crear la tanda" }).tap();
  const print = page.getByRole("button", { name: /Imprimir 20 papeles en 2 hojas/ });
  await expect(print).toBeVisible();
  // Veinte códigos distintos en la copia que sale de la impresora.
  const codes = await page.locator(".print-only .paper-code").allTextContents();
  expect(new Set(codes).size).toBe(20);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wide).toBe(0);
  const mine = await api<any[]>("GET", BATCHES, { token: await token("admin") });
  batches.push(mine.find((b) => b.title === title).batch_id);
});

test("lo escanea en la calle, lo guarda y se lo descuentan al pagar", async ({ page, browser }) => {
  const c = await cuenta("papel", "Recorrido Con Papel");
  names.push(c.name);
  await limpiar(c);
  const [code] = await batch(unique("Calle"), 2);
  await page.goto(`/#/cupon/${code}`);
  await expect(page.getByRole("heading", { name: "Tienes un cupón" })).toBeVisible();
  await expect(page.getByText("50 % menos en 1 Humita")).toBeVisible();
  await page.getByRole("button", { name: "Guardar en mi cuenta" }).tap();
  await entrar(page, c);
  await expect(page.getByRole("heading", { name: "Ya es tuyo" })).toBeVisible();
  // Lo vuelve a escanear: sigue siendo suyo, sin sustos.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ya es tuyo" })).toBeVisible();
  await page.getByRole("link", { name: "Todos mis cupones" }).tap();
  await expect(page.getByText("50 % menos en 1 Humita").first()).toBeVisible();

  const o = await api("POST", "/api/orders", {
    token: c.token,
    body: { notes: "", mode: "pickup", items: [await item("Humita", 2)] },
  });
  await status(o.order_id, "confirmed");
  const context = await browser.newContext();
  const panel = await context.newPage();
  await enter(panel, "salon");
  const s = await charge(panel, c.name);
  await s
    .getByRole("button", { name: /^Descontar/ })
    .first()
    .tap();
  await expect(s.getByText(/descontado/)).toBeVisible();
  // La mitad de una sola humita, aunque lleve dos.
  expect(await totalOf(o.order_id)).toBeCloseTo(o.total * 0.75, 2);
  await context.close();
});

test("trae el papel y no usa la app: el mesero escribe el código y vale una vez", async ({
  page,
}) => {
  const [code] = await batch(unique("Caja"), 1);
  const [first, second] = [unique("Doña Rosa"), unique("Don Luis")];
  names.push(first, second);
  const o = await place(first, [await item("Humita")]);
  await place(second, [await item("Humita")]);
  await enter(page, "salon");
  const reads = async (name: string) => {
    const s = await charge(page, name);
    await s.getByRole("button", { name: "Leer cupón impreso" }).tap();
    await s.getByRole("button", { name: "Escribir el código" }).tap();
    await s.getByLabel("Código del cupón").fill(`${code!.slice(0, 5)}-${code!.slice(5)}`);
    await s.getByRole("button", { name: "Buscar" }).tap();
    return s;
  };
  let s = await reads(first);
  await s.getByRole("button", { name: /^Descontar/ }).tap();
  await expect(s.getByText(/descontado/)).toBeVisible();
  expect(Math.abs((await totalOf(o.order_id)) - o.total / 2)).toBeLessThan(0.011);
  await s.getByRole("button", { name: "Cerrar", exact: true }).tap();
  s = await reads(second);
  await expect(s.getByText("Ese cupón ya se usó.")).toBeVisible();
});

test("dos personas guardan el mismo papel a la vez: es de una sola", async () => {
  const [code] = await batch(unique("Foto"), 1);
  const people = await Promise.all([cuenta("foto-a", "Foto A"), cuenta("foto-b", "Foto B")]);
  const results = await Promise.allSettled(
    people.map((c) => api("POST", `/api/me/cards/${code}`, { token: c.token })),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
  expect(lost.reason.code).toBe("card_taken");
});
