import { expect, test, type Page } from "@playwright/test";
import {
  api,
  dishes,
  enter,
  kitchen,
  orders,
  place,
  status,
  sweep,
  TENANT,
  token,
  unique,
  type Placed,
} from "./ayuda";

// La cocina, con el celular apoyado en la mesa y las manos ocupadas.

const PARK = "Local del parque";
const who = unique("Cocina");
test.afterAll(() => sweep(who));

let park: string;
test.beforeAll(async () => {
  const list = await api<{ location_id: string; name: string }[]>(
    "GET",
    `/api/tenants/${TENANT}/locations`,
    { token: await token("admin") },
  );
  park = list.find((l) => l.name === PARK)!.location_id;
});

async function line(name: string, quantity = 1, choice?: string, location = park) {
  const dish = (await dishes(location)).find((d) => d.name === name)!;
  return {
    product_id: dish.product_id,
    quantity,
    note: "",
    options: choice ? [{ group: dish.options[0]!.name, choice }] : [],
  };
}
/** Un pedido para llevar en el local del parque, ya en la cocina. */
const order = async (name: string, ...items: unknown[]) =>
  place(name, items.length ? items : [await line("Humita", 2)], { location_id: park });
const server = async (o: Placed) =>
  (await orders()).find((x) => x.order_id === o.order_id)!.kitchen_status;

const card = (page: Page, name: string) => page.getByRole("article").filter({ hasText: name });
const tab = (page: Page, name: "Por hacer" | "Preparando" | "Listo") =>
  page.getByRole("button", { name: new RegExp(`^${name}`) }).tap();
const open = (page: Page) => enter(page, "cocina", "cocina", park);

/** Dos toques en el mismo punto, sin mirar qué quedó ahí después del primero. */
async function twice(page: Page, name: string, button: string) {
  const target = card(page, name).getByRole("button", { name: button, exact: true });
  // Al centro: en el borde lo tapa la barra de abajo, y este toque va por coordenadas.
  await target.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
}

test("dos toques seguidos en Empezar mueven un solo pedido", async ({ page }) => {
  const [a, b] = [`${who} doble A`, `${who} doble B`];
  const first = await order(a);
  const second = await order(b);
  await open(page);
  await twice(page, a, "Empezar");
  await expect.poll(() => server(first)).toBe("preparing");
  await expect(card(page, a)).toHaveCount(0);
  await expect(card(page, b)).toBeVisible();
  expect(await server(second)).toBe("queued");
});

test("dos toques seguidos en Está listo mueven un solo pedido", async ({ page }) => {
  const [a, b] = [`${who} listo A`, `${who} listo B`];
  const first = await order(a);
  const second = await order(b);
  await kitchen(first.order_id, "preparing");
  await kitchen(second.order_id, "preparing");
  await open(page);
  await tab(page, "Preparando");
  await twice(page, a, "Está listo");
  await expect.poll(() => server(first)).toBe("ready");
  await expect(card(page, a)).toHaveCount(0);
  await expect(card(page, b)).toBeVisible();
  expect(await server(second)).toBe("preparing");
});

test("toca Entregado sin querer y Deshacer le devuelve el pedido", async ({ page }) => {
  const name = `${who} entregado`;
  const o = await order(name);
  await kitchen(o.order_id, "preparing");
  await kitchen(o.order_id, "ready");
  await open(page);
  await tab(page, "Listo");
  await card(page, name).getByRole("button", { name: "Entregado" }).tap();
  await expect(card(page, name)).toHaveCount(0);
  await expect.poll(() => server(o)).toBe("delivered");
  await page.getByRole("button", { name: "Deshacer" }).tap();
  await expect(card(page, name)).toBeVisible();
  await expect.poll(() => server(o)).toBe("ready");
});

test("le corrigen un pedido ya empezado y lo lee aunque recargue", async ({ page }) => {
  const name = `${who} corregido`;
  const o = await order(name, await line("Humita", 3), await line("Tigrillo", 1));
  await kitchen(o.order_id, "preparing");
  await open(page);
  await tab(page, "Preparando");
  await expect(card(page, name)).toBeVisible();
  const humita = o.items.find((i) => i.name === "Humita")!;
  await api("PUT", `/api/orders/${o.order_id}/items`, {
    token: await token("salon"),
    body: { items: [{ item_id: humita.item_id, quantity: 1 }] },
  });
  const alert = page.getByRole("alert").filter({ hasText: `Cambió el ${o.order_number}` });
  const reads = async () => {
    await expect(alert.getByText("Ya no: 3 × Humita")).toBeVisible();
    await expect(alert.getByText("Ahora: 1 × Humita")).toBeVisible();
  };
  await reads();
  await page.reload();
  await reads();
  await alert.getByRole("button", { name: "Entendido" }).tap();
  await expect(alert).toHaveCount(0);
  await page.reload();
  await tab(page, "Preparando");
  await expect(card(page, name)).toContainText("1 ×");
  await expect(alert).toHaveCount(0);
});

test("le cancelan uno empezado con la app cerrada y al volver lo ve", async ({ page }) => {
  const name = `${who} cancelado`;
  const o = await order(name);
  await kitchen(o.order_id, "preparing");
  await open(page);
  const url = page.url();
  await tab(page, "Preparando");
  await expect(card(page, name)).toBeVisible();
  await page.goto("about:blank");
  await status(o.order_id, "cancelled");
  await page.goto(url);
  const alert = page.getByRole("alert").filter({ hasText: `Ya no prepares el ${o.order_number}` });
  await expect(alert).toContainText("2 × Humita");
  await expect(alert).toContainText("Motivo: Recorrido de prueba");
  await alert.getByRole("button", { name: "Entendido" }).tap();
  await expect(alert).toHaveCount(0);
});

test("marca listo sin internet y al volver la conexión queda guardado", async ({
  page,
  context,
}) => {
  const name = `${who} sin red`;
  const o = await order(name);
  await kitchen(o.order_id, "preparing");
  await open(page);
  await tab(page, "Preparando");
  await expect(card(page, name)).toBeVisible();
  await context.setOffline(true);
  await card(page, name).getByRole("button", { name: "Está listo" }).tap();
  await tab(page, "Listo");
  await expect(card(page, name)).toContainText("Se guarda al volver el internet");
  expect(await server(o)).toBe("preparing");
  await context.setOffline(false);
  await expect.poll(() => server(o), { timeout: 20_000 }).toBe("ready");
  await expect(card(page, name)).not.toContainText("Se guarda al volver el internet");
});

test("el total suma el mismo plato aunque vaya con opciones distintas", async ({ page }) => {
  const dish = "Café de Loja";
  await order(`${who} café A`, await line(dish, 2, "Entera"));
  await order(`${who} café B`, await line(dish, 3, "Deslactosada"));
  await open(page);
  const total = page.getByRole("region", { name: "Total por preparar" });
  const more = total.getByRole("button", { name: /platos más/ });
  await expect(total).toBeVisible();
  if (await more.count()) await more.tap();
  const row = total.getByRole("listitem").filter({ hasText: dish });
  await expect(row).toHaveCount(1);
  // Otros piden a la vez: lo que se compara es lo que hay en el servidor en ese momento.
  await expect(async () => {
    const waiting = (await orders()).filter(
      (o: any) =>
        o.location_id === park &&
        !["pending", "cancelled"].includes(o.status) &&
        ["queued", "preparing"].includes(o.kitchen_status) &&
        !(o.scheduled_for && Date.parse(o.scheduled_for) - Date.now() > 3_600_000),
    );
    const cups = waiting.flatMap((o: any) => o.items).filter((i: any) => i.name === dish);
    const sum = (list: any[]) => list.reduce((n, i) => n + i.quantity, 0);
    expect(sum(cups)).toBeGreaterThanOrEqual(5);
    await expect(row).toContainText(new RegExp(`^${sum(cups)} ${dish}`), { timeout: 1000 });
    for (const milk of ["Entera", "Deslactosada"])
      await expect(row).toContainText(
        `${sum(cups.filter((i: any) => i.options[0]?.choice === milk))} ${milk}`,
        { timeout: 1000 },
      );
  }).toPass();
});

test("lo del otro local no suena ni sube el globo de Cocina", async ({ page }) => {
  // Cada aviso sale escrito a la vez que suena: se anotan todos, aunque duren poco.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as any).seen = seen;
    new MutationObserver(() => seen.push(document.body?.innerText ?? "")).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  await open(page);
  await page.getByRole("button", { name: "Activar sonido" }).tap();
  const main = await (await dishes()).find((d) => d.name === "Humita")!;
  const heard = page.waitForResponse((r) => r.url().endsWith("/api/orders"));
  const there = await place(`${who} principal`, [
    { product_id: main.product_id, quantity: 1, note: "", options: [] },
  ]);
  await heard;
  const here = await order(`${who} aquí`);
  await expect(page.getByText(`Pedido ${here.order_number} para preparar`)).toBeVisible();
  const link = page
    .getByRole("navigation", { name: "Secciones", exact: true })
    .getByRole("link", { name: /Cocina/ });
  await expect(async () => {
    const queued = (await orders()).filter(
      (o: any) =>
        o.location_id === park &&
        !["pending", "cancelled"].includes(o.status) &&
        o.kitchen_status === "queued",
    );
    await expect(link).toHaveText(new RegExp(`^${queued.length} por atender`), { timeout: 1000 });
  }).toPass();
  const texts: string[] = await page.evaluate(() => (window as any).seen);
  expect(texts.filter((t) => t.includes(`Pedido ${there.order_number}`))).toEqual([]);
});
