import { expect, test, type Page } from "@playwright/test";
import { api, dishes, kitchen, orderOf, phone, status, sweep, token, unique, visit } from "./ayuda";
import {
  agregar,
  cantidad,
  confirmar,
  cuenta,
  entrar,
  enviar,
  estado,
  limpiar,
  misPedidos,
  misReservas,
  siEnviar,
  verPedido,
} from "./cuenta";

// Lo que hace un cliente en su celular. Este archivo usa la Mesa 5.

const MESA = "Mesa 5";
const names: string[] = [];
const who = (name: string) => {
  const n = unique(name);
  names.push(n);
  return n;
};
test.afterEach(() => sweep(...names));
test.afterAll(() => sweep(...names));

const only = async (name: string) => {
  const found = await orderOf(name);
  expect(found).toHaveLength(1);
  return found[0]!;
};

async function sentOneDish(page: Page, name: string) {
  await visit(page, MESA);
  await agregar(page, "Tigrillo");
  await verPedido(page);
  await enviar(page, name);
  return only(name);
}

test("llega con el QR, pide con solo su nombre y ve avanzar su pedido solo", async ({ page }) => {
  const name = who("Ana");
  await visit(page, MESA);
  await agregar(page, "Bolón de verde", "Queso");
  await agregar(page, "Tigrillo");
  await verPedido(page);
  await enviar(page, name);
  const order = await only(name);
  expect(order.items.map((i) => i.name).sort()).toEqual(["Bolón de verde", "Tigrillo"]);
  await status(order.order_id, "confirmed");
  await expect(estado(page, "Confirmado")).toBeVisible();
  await kitchen(order.order_id, "preparing");
  await expect(estado(page, "En la cocina")).toBeVisible();
  await kitchen(order.order_id, "ready");
  await expect(estado(page, "Listo, va a tu mesa")).toBeVisible();
});

test("se arrepiente antes de enviar y el total que ve es el que se cobra", async ({ page }) => {
  const name = who("Beto");
  await visit(page, MESA);
  await agregar(page, "Tigrillo");
  await agregar(page, "Humita");
  await agregar(page, "Cecina lojana");
  await verPedido(page);
  await cantidad(page, "Cecina lojana").getByRole("button", { name: "Quitar uno" }).tap();
  await expect(cantidad(page, "Cecina lojana")).toHaveCount(0);
  await cantidad(page, "Humita").getByRole("button", { name: "Agregar uno" }).tap();
  await cantidad(page, "Humita").getByRole("button", { name: "Agregar uno" }).tap();
  await cantidad(page, "Humita").getByRole("button", { name: "Quitar uno" }).tap();
  await expect(cantidad(page, "Humita").getByRole("status")).toHaveText("2");

  const price = async (dish: string) => (await dishes()).find((d) => d.name === dish)!.price;
  const total = (await price("Tigrillo")) + 2 * (await price("Humita"));
  const shown = new RegExp(`Total\\s*\\$\\s?${total.toFixed(2).replace(".", "[.,]")}`);
  await expect(page.getByRole("dialog", { name: "Tu pedido" })).toContainText(shown);
  await enviar(page, name);
  const order = await only(name);
  expect(order.total).toBeCloseTo(total, 2);
  expect(order.items.map((i) => `${i.quantity} ${i.name}`).sort()).toEqual([
    "1 Tigrillo",
    "2 Humita",
  ]);
});

test("cancela antes de que confirmen y el pedido queda cancelado", async ({ page }) => {
  const name = who("Carla");
  await sentOneDish(page, name);
  await page.getByRole("button", { name: "Cancelar pedido" }).tap();
  await expect(page.getByRole("heading", { name: "Pedidos anteriores" })).toBeVisible();
  await expect(page.getByText("Cancelado").first()).toBeVisible();
  expect((await only(name)).status).toBe("cancelled");
});

test("quiere cancelar cuando ya lo confirmaron y se le dice que avise", async ({ page }) => {
  // Sin avisos en vivo: su pantalla no se entera de la confirmación.
  await page.route(/\/api\/orders\/stream/, (r) => r.abort("internetdisconnected"));
  const name = who("Dario");
  const order = await sentOneDish(page, name);
  await status(order.order_id, "confirmed");
  await page.getByRole("button", { name: "Cancelar pedido" }).tap();
  await expect(
    page.getByText("El negocio ya confirmó tu pedido. Para cancelarlo, avísales."),
  ).toBeVisible();
  expect((await only(name)).status).toBe("confirmed");
});

test("el negocio le cancela con un motivo y lo ve sin recargar", async ({ page }) => {
  const name = who("Elena");
  const order = await sentOneDish(page, name);
  const reason = unique("Se nos acabó el verde");
  await status(order.order_id, "cancelled", { cancel_reason: reason });
  await expect(page.getByText(`Motivo: ${reason}`)).toBeVisible();
  await expect(estado(page, "Enviado")).toHaveCount(0);
});

test("dos en la misma mesa ven lo del otro y piden la cuenta por separado", async ({
  page,
  browser,
}) => {
  const [fabi, gil] = [who("Fabi"), who("Gil")];
  const other = await phone(browser);
  await sentOneDish(page, fabi);
  await visit(other, MESA);
  await agregar(other, "Humita");
  await verPedido(other);
  await enviar(other, gil);
  for (const name of [fabi, gil]) await status((await only(name)).order_id, "confirmed");

  for (const [mine, theirs, dish] of [
    [page, gil, "Humita"],
    [other, fabi, "Tigrillo"],
  ] as const) {
    const table = mine.getByRole("region", { name: `Lo que va en ${MESA}` });
    // A la mesa solo se muestra el nombre de pila.
    const row = table.getByRole("listitem").filter({ hasText: theirs.split(" ")[0]! });
    await expect(row).toContainText(dish, {
      timeout: 15_000,
    });
    await mine.getByRole("button", { name: "Pedir la cuenta" }).tap();
    await mine.getByRole("button", { name: /Cada quien lo suyo/ }).tap();
    await expect(mine.getByText("Pediste tu cuenta aparte.")).toBeVisible();
  }
  for (const name of [fabi, gil])
    expect(await only(name)).toMatchObject({ call: "bill", bill_mode: "each" });
  await other.context().close();
});

test("se agota un plato con el pedido armado: lo quita y envía el resto", async ({ page }) => {
  const name = who("Hugo");
  const dish = (await dishes()).find((d) => d.name === "Repe lojano")!;
  const stock = async (available: boolean) =>
    api("PUT", `/api/catalog/products/${dish.product_id}/stock`, {
      token: await token("cocina"),
      body: { available },
    });
  await stock(true);
  try {
    await visit(page, MESA);
    await agregar(page, dish.name);
    await agregar(page, "Humita");
    await verPedido(page);
    await confirmar(page, name);
    await stock(false);
    await siEnviar(page).tap();
    const alert = page.getByRole("alert").filter({ hasText: dish.name });
    await expect(alert).toBeVisible();
    await alert.getByRole("button", { name: "Quitarlo" }).tap();
    await expect(cantidad(page, dish.name)).toHaveCount(0);
    // La pregunta final vuelve sola, ya sin ese plato.
    await siEnviar(page).tap();
    await expect(estado(page, "Enviado")).toBeVisible();
    expect((await only(name)).items.map((i) => i.name)).toEqual(["Humita"]);
  } finally {
    await stock(true);
  }
});

test("con su cuenta pide para llevar, reserva para mañana y cancela la reserva", async ({
  page,
}) => {
  const c = await cuenta("cinco", "Recorrido Mesa Cinco");
  names.push(c.name);
  await limpiar(c);
  const before = (await misPedidos(c)).length;

  await visit(page);
  await agregar(page, "Humita");
  await verPedido(page);
  await page.getByText("Pasar a retirar").tap();
  await confirmar(page);
  await siEnviar(page).tap();
  await entrar(page, c);
  await expect(estado(page, "Enviado")).toBeVisible();
  const mine = await misPedidos(c);
  expect(mine).toHaveLength(before + 1);
  expect(mine.filter((o) => o.status === "pending")).toMatchObject([{ mode: "pickup" }]);

  await page.getByRole("button", { name: "Cerrar el pedido" }).tap();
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
  const table = spaces
    .filter((a) => a.location_id === null)
    .flatMap((a) => a.tables)
    .find((t: any) => t.label === MESA);
  const day = await api<any>("GET", `/api/reservations/availability?date=${tomorrow}`, {
    token: c.token,
  });
  const slot = day.slots.find(
    (s: any) => s.available >= 2 && !s.taken_tables.includes(table.table_id),
  );
  await page.getByRole("button", { name: label, exact: true }).tap();
  await page.getByRole("button", { name: slot.starts_at.slice(11, 16), exact: true }).tap();
  await page.getByRole("button", { name: new RegExp(`^${MESA}(?!\\d)`) }).tap();
  await page.getByRole("button", { name: `Quiero ${MESA}` }).tap();
  await page.getByRole("button", { name: "Reservar mi mesa" }).tap();
  await expect(page.getByRole("status").filter({ hasText: "Listo, te esperan" })).toBeVisible();
  const open = async () =>
    (await misReservas(c)).filter((r) => ["pending", "confirmed"].includes(r.status));
  expect(await open()).toMatchObject([{ table_label: MESA, party_size: 2 }]);

  const list = page.getByRole("region", { name: "Mis reservas aquí" });
  await list.getByRole("button", { name: "Cancelar reserva" }).tap();
  await list.getByRole("button", { name: "Sí, cancelar" }).tap();
  await expect(list).toHaveCount(0);
  await expect(page.getByText("Listo, te esperan")).toHaveCount(0);
  expect(await open()).toHaveLength(0);
});

test("cierra la app con el carrito a medias y al volver sigue ahí", async ({ context }) => {
  const first = await context.newPage();
  await visit(first, MESA);
  await agregar(first, "Bolón de verde", "Chicharrón");
  await agregar(first, "Humita");
  await agregar(first, "Humita");
  await first.close();

  const again = await context.newPage();
  await visit(again);
  await verPedido(again);
  await expect(cantidad(again, "Humita").getByRole("status")).toHaveText("2");
  await expect(cantidad(again, "Bolón de verde").getByRole("status")).toHaveText("1");
  await expect(again.getByRole("dialog", { name: "Tu pedido" })).toContainText("Chicharrón");
});
