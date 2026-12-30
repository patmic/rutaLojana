import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  api,
  cutOnce,
  dishes,
  enter,
  kitchen,
  orderOf,
  orders,
  place,
  sheet,
  sweep,
  TENANT,
  tile,
  token,
  unique,
} from "./ayuda";

// El mesero, de pie, con una mano y la terraza llena.

const PARK = "Local del parque";
const who = unique("Mesero");
/** Recepción usa las mismas mesas: se turnan para no sentarse encima. */
const LOCK = join(tmpdir(), "rl-recorridos-mesas-parque");

let park: string;
test.beforeAll(async () => {
  test.setTimeout(400_000);
  for (;;) {
    try {
      mkdirSync(LOCK);
      break;
    } catch {
      // Un turno que murió sin soltar las mesas no bloquea para siempre.
      if (Date.now() - statSync(LOCK).mtimeMs > 300_000) rmSync(LOCK, { recursive: true });
      else await new Promise((r) => setTimeout(r, 1000));
    }
  }
  const list = await api<{ location_id: string; name: string }[]>(
    "GET",
    `/api/tenants/${TENANT}/locations`,
    { token: await token("admin") },
  );
  park = list.find((l) => l.name === PARK)!.location_id;
});
test.afterEach(() => sweep(who));
test.afterAll(() => rmSync(LOCK, { recursive: true, force: true }));

const dish = async (name: string) => (await dishes(park)).find((d) => d.name === name)!;
/** Un pedido de la mesa que ya está en la cocina, tomado desde otro celular. */
async function at(table: string, name: string, plate = "Humita", quantity = 1) {
  const items = [{ product_id: (await dish(plate)).product_id, quantity, note: "", options: [] }];
  return place(name, items, { location_id: park, mode: "dine_in", table_label: table });
}
const salon = (page: Page) => enter(page, "salon", "salon", park);
const add = (page: Page, name: string) =>
  sheet(page)
    .getByRole("button", { name: `Agregar ${name}`, exact: true })
    .tap();
const client = (page: Page) => sheet(page).getByLabel("Nombre del cliente (opcional)");
const send = (page: Page) =>
  sheet(page)
    .getByRole("button", { name: /^Enviar a la cocina/ })
    .tap();
async function take(page: Page, table: string) {
  await tile(page, table).tap();
  await sheet(page).getByRole("button", { name: "Tomar pedido" }).tap();
  await expect(sheet(page).getByLabel("Buscar en la carta")).toBeVisible();
}

test("toma un pedido con opción y nota y llega a la cocina", async ({ page, browser }) => {
  const name = `${who} nota`;
  await salon(page);
  await take(page, "Mesa 2");
  await add(page, "Bolón de verde");
  await sheet(page).getByRole("button", { name: "Queso" }).tap();
  await sheet(page).getByLabel("Algo que debamos saber (opcional)").fill("Bien tostado");
  await sheet(page)
    .getByRole("button", { name: /^Agregar \$/ })
    .tap();
  await client(page).fill(name);
  await send(page);
  await expect(page.getByText(/Pedido \d+ en la cocina/)).toBeVisible();
  await expect(tile(page, "Mesa 2")).toContainText("Ocupada");

  const [order] = await orderOf(name);
  const cook = await (await browser.newContext()).newPage();
  await enter(cook, "cocina", "cocina", park);
  const card = cook.getByRole("article").filter({ hasText: `Pedido ${order!.order_number}` });
  await expect(card).toContainText("Bolón de verde");
  await expect(card).toContainText("Queso");
  await expect(card).toContainText("Bien tostado");
  await cook.context().close();
});

test("recarga a medio pedido y lo completa sin perder lo anotado", async ({ page }) => {
  const name = `${who} recarga`;
  await salon(page);
  await take(page, "Mesa 3");
  await add(page, "Humita");
  await add(page, "Humita");
  await client(page).fill(name);
  await page.reload();
  await expect(tile(page, "Mesa 3")).toContainText("2 sin enviar");
  expect(await orderOf(name)).toHaveLength(0);
  await take(page, "Mesa 3");
  await expect(sheet(page).getByText("Seguimos donde te quedaste.")).toBeVisible();
  await add(page, "Tigrillo");
  await send(page);
  await expect(page.getByText(/Pedido \d+ en la cocina/)).toBeVisible();
  await expect(tile(page, "Mesa 3")).not.toContainText("sin enviar");
  const [order] = await orderOf(name);
  expect(order!.items.map((i) => `${i.quantity} ${i.name}`).sort()).toEqual([
    "1 Tigrillo",
    "2 Humita",
  ]);
});

test("se corta el internet al enviar y el pedido no se duplica", async ({ page }) => {
  const name = `${who} corte`;
  await salon(page);
  await take(page, "Mesa 2");
  await add(page, "Humita");
  await client(page).fill(name);
  const happened = await cutOnce(page, "POST", /\/api\/orders$/, "después");
  await send(page);
  await expect(
    sheet(page)
      .getByText(/no sabemos si llegó/)
      .first(),
  ).toBeVisible();
  expect(happened()).toBe(true);
  await sheet(page).getByRole("button", { name: "Enviar otra vez" }).tap();
  await expect(page.getByText(/Pedido \d+ en la cocina/)).toBeVisible();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  expect(await orderOf(name)).toHaveLength(1);
});

test("un plato se agota mientras lo anota y se lo dicen por su nombre", async ({ page }) => {
  const name = `${who} agotado`;
  const repe = await dish("Repe lojano");
  const stock = async (available: boolean) =>
    api("PUT", `/api/catalog/products/${repe.product_id}/stock`, {
      token: await token("cocina"),
      body: { available },
    });
  try {
    await salon(page);
    await take(page, "Mesa 3");
    await add(page, "Repe lojano");
    await add(page, "Humita");
    await client(page).fill(name);
    await stock(false);
    await send(page);
    await expect(sheet(page).getByText(/Ya no hay Repe lojano\./)).toBeVisible();
    expect(await orderOf(name)).toHaveLength(0);
    await send(page);
    await expect(page.getByText(/Pedido \d+ en la cocina/)).toBeVisible();
    const [order] = await orderOf(name);
    expect(order!.items.map((i) => i.name)).toEqual(["Humita"]);
  } finally {
    await stock(true);
  }
});

test("dos toques en Entregado no marcan el de abajo, y Deshacer lo devuelve", async ({ page }) => {
  const first = await at("Mesa 2", `${who} primero`);
  const second = await at("Mesa 3", `${who} segundo`);
  for (const o of [first, second]) {
    await kitchen(o.order_id, "preparing");
    await kitchen(o.order_id, "ready");
  }
  const state = async (id: string) =>
    (await orders()).find((o) => o.order_id === id)!.kitchen_status;
  await salon(page);
  const queue = page.getByRole("region", { name: "Por atender" });
  const row = (n: number) => queue.getByRole("listitem").filter({ hasText: `Pedido ${n} listo` });
  const button = row(first.order_number).getByRole("button", { name: "Entregado" });
  await button.scrollIntoViewIfNeeded();
  const box = (await button.boundingBox())!;
  const point = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.touchscreen.tap(...point);
  await page.touchscreen.tap(...point);
  await expect(row(first.order_number)).toHaveCount(0);
  await expect.poll(() => state(first.order_id)).toBe("delivered");
  await expect(row(second.order_number)).toBeVisible();
  expect(await state(second.order_id)).toBe("ready");
  await page.getByRole("button", { name: "Deshacer" }).tap();
  await expect(row(first.order_number)).toBeVisible();
  await expect.poll(() => state(first.order_id)).toBe("ready");
});

const tables = async () =>
  Object.fromEntries(
    (await orders())
      .filter((o: any) => o.customer_name.startsWith(who) && o.status !== "cancelled")
      .map((o: any) => [o.customer_name.replace(`${who} `, ""), o.table_label]),
  );

test("pasa un solo pedido a otra mesa", async ({ page }) => {
  await at("Mesa 2", `${who} queda`);
  const goes = await at("Mesa 2", `${who} va`, "Tigrillo");
  await salon(page);
  await tile(page, "Mesa 2").tap();
  await sheet(page).getByRole("button", { name: "Cambiar de mesa" }).tap();
  await sheet(page)
    .getByRole("checkbox", { name: new RegExp(`${who} queda`) })
    .tap();
  await sheet(page).getByLabel("¿A qué mesa?").selectOption("Mesa 3");
  await sheet(page).getByRole("button", { name: "Pasar 1 pedido" }).tap();
  await expect(page.getByText("Pasó a Mesa 3")).toBeVisible();
  await expect.poll(tables).toEqual({ queda: "Mesa 2", va: "Mesa 3" });
  await tile(page, "Mesa 3").tap();
  await expect(sheet(page).getByText(`${goes.order_number}.`)).toBeVisible();
});

test("pasar a una mesa ocupada pregunta antes de juntar las cuentas", async ({ page }) => {
  await at("Mesa 2", `${who} dos`);
  await at("Mesa 3", `${who} tres`);
  await salon(page);
  await tile(page, "Mesa 2").tap();
  await sheet(page).getByRole("button", { name: "Cambiar de mesa" }).tap();
  await sheet(page).getByLabel("¿A qué mesa?").selectOption("Mesa 3");
  await sheet(page).getByRole("button", { name: "Pasar todo" }).tap();
  const ask = page.getByRole("alertdialog", { name: "Mesa 3 está ocupada" });
  await expect(ask).toContainText("Quedaría una sola cuenta.");
  await ask.getByRole("button", { name: "Elegir otra mesa" }).tap();
  expect(await tables()).toEqual({ dos: "Mesa 2", tres: "Mesa 3" });
  await sheet(page).getByRole("button", { name: "Pasar todo" }).tap();
  await ask.getByRole("button", { name: "Sí, juntarlas" }).tap();
  await expect.poll(tables).toEqual({ dos: "Mesa 3", tres: "Mesa 3" });
  await expect(tile(page, "Mesa 2")).toContainText("Libre");
});

test("toca fuera con un pedido a medias y le preguntan antes de borrarlo", async ({ page }) => {
  await salon(page);
  await take(page, "Mesa 2");
  await add(page, "Humita");
  await page.touchscreen.tap(195, 12);
  const ask = page.getByRole("alertdialog", { name: "¿Salir sin terminar?" });
  await expect(ask).toContainText("todavía no se envió a la cocina");
  await ask.getByRole("button", { name: "Seguir aquí" }).tap();
  await expect(sheet(page).getByRole("group", { name: "Cantidad de Humita" })).toContainText("1");
  await page.touchscreen.tap(195, 12);
  await ask.getByRole("button", { name: "Sí, salir" }).tap();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  await expect(tile(page, "Mesa 2")).not.toContainText("sin enviar");
});

test("se fueron sin pagar: cancela toda la mesa con un solo motivo", async ({ page }) => {
  await at("Mesa 3", `${who} fuga A`);
  await at("Mesa 3", `${who} fuga B`, "Tigrillo");
  await salon(page);
  await tile(page, "Mesa 3").tap();
  await sheet(page).getByRole("button", { name: "Se fueron: cancelar los 2 pedidos" }).tap();
  await sheet(page).getByRole("button", { name: "Se fue sin pagar" }).tap();
  await sheet(page).getByRole("button", { name: "Cancelar los 2 pedidos" }).tap();
  await expect(page.getByText("2 pedidos cancelados")).toBeVisible();
  const mine = async () =>
    (await orders())
      .filter((o: any) => o.customer_name.startsWith(`${who} fuga`))
      .map((o: any) => `${o.status}: ${o.cancel_reason}`);
  await expect.poll(mine).toEqual(["cancelled: Se fue sin pagar", "cancelled: Se fue sin pagar"]);
  await page.keyboard.press("Escape");
  await expect(tile(page, "Mesa 3")).toContainText("Libre");
});
