import { expect, test, type Page } from "@playwright/test";
import {
  api,
  cutOnce,
  dishes,
  enter,
  failOnce,
  kitchen,
  orderOf,
  place,
  sheet,
  sweep,
  TENANT,
  token,
  unique,
  type Placed,
} from "./ayuda";

// Despacho y caja: el mostrador, el teléfono y la plata.

const PARK = "Local del parque";
const who = unique("Despacho");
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

const humitas = async (quantity: number) => [
  {
    product_id: (await dishes(park)).find((d) => d.name === "Humita")!.product_id,
    quantity,
    note: "",
    options: [],
  },
];
/** Dos humitas para llevar: $3,50, ya en la cocina. */
const order = async (name: string) => place(name, await humitas(2), { location_id: park });
const ready = async (o: Placed) => {
  await kitchen(o.order_id, "preparing");
  await kitchen(o.order_id, "ready");
};
/** Lo cobra otra persona, desde su equipo. */
const paidElsewhere = async (o: Placed, payment_method: string) =>
  api("POST", "/api/orders/charge", {
    token: await token("despacho"),
    body: { order_ids: [o.order_id], payment_method },
  });
const server = async (name: string) => (await orderOf(name))[0] as any;

const counter = (page: Page) => enter(page, "despacho", "pedidos", park);
const search = (page: Page, text: string) =>
  page.getByLabel("Buscar por nombre, número o mesa").fill(text);
const card = (page: Page, name: string) => page.getByRole("article").filter({ hasText: name });
/** La busca por su nombre y abre su cuenta. */
async function bill(page: Page, name: string) {
  await search(page, name);
  await card(page, name).getByRole("button", { name: "Cobrar", exact: true }).tap();
  await expect(sheet(page).getByText("¿Cómo paga?")).toBeVisible();
}
const way = (page: Page, name: string) =>
  sheet(page)
    .getByRole("group", { name: "Forma de pago" })
    .getByRole("button", { name, exact: true })
    .tap();
const confirm = (page: Page) =>
  sheet(page)
    .getByRole("button", { name: /^(Cobrar|Ya llegó el pago de) \$/ })
    .tap();
const money = (n: string) => new RegExp(`\\$\\s?${n}`);

test("encuentra por su nombre un pedido y ve si está listo y pagado", async ({ page }) => {
  const [a, b] = [`${who} Rosa`, `${who} Tomás`];
  const first = await order(a);
  const second = await order(b);
  await order(`${who} Julia`);
  await ready(first);
  await ready(second);
  await paidElsewhere(second, "cash");
  await counter(page);
  await search(page, a);
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(card(page, a)).toContainText("Listo");
  await expect(card(page, a)).toContainText("Por cobrar");
  await search(page, b);
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(card(page, b)).toContainText("Listo");
  await expect(card(page, b)).toContainText("Pagado en efectivo");
});

test("cobra mitad en efectivo y mitad por transferencia", async ({ page }) => {
  const name = `${who} mitades`;
  await order(name);
  await counter(page);
  await bill(page, name);
  await sheet(page).getByRole("button", { name: "De varias formas" }).tap();
  await sheet(page).getByLabel("Efectivo", { exact: true }).fill("1,75");
  await sheet(page).getByRole("button", { name: "Poner en Transferencia lo que falta" }).tap();
  await expect(sheet(page).getByLabel("Transferencia", { exact: true })).toHaveValue("1.75");
  await confirm(page);
  await expect(sheet(page).getByRole("status")).toContainText("Cobrado");
  expect(await server(name)).toMatchObject({
    status: "paid",
    payment_method: "mixed",
    pay_split: { cash: 1.75, transfer: 1.75 },
  });
});

test("le dan un billete de más pagando de varias formas y ve el vuelto", async ({ page }) => {
  const name = `${who} billete`;
  await order(name);
  await counter(page);
  await bill(page, name);
  await sheet(page).getByRole("button", { name: "De varias formas" }).tap();
  await sheet(page).getByLabel("Transferencia", { exact: true }).fill("1,50");
  await sheet(page).getByLabel("Efectivo", { exact: true }).fill("5");
  await expect(sheet(page).getByText(/^Vuelto\s*\$\s?3[,.]00$/)).toBeVisible();
  await confirm(page);
  await expect(sheet(page).getByText("Dale de vuelto")).toContainText(money("3[,.]00"));
  expect(await server(name)).toMatchObject({
    status: "paid",
    pay_split: { cash: 2, transfer: 1.5 },
  });
});

test("se corta el internet después de cobrar: ve el vuelto y no cobra dos veces", async ({
  page,
}) => {
  const name = `${who} corte`;
  const o = await order(name);
  await ready(o);
  await counter(page);
  await bill(page, name);
  await way(page, "Efectivo");
  await sheet(page).getByLabel("Otra cantidad").fill("20");
  let sent = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/orders/charge")) sent++;
  });
  const happened = await cutOnce(page, "POST", /\/api\/orders\/charge$/, "después");
  await confirm(page);
  // La cuenta se entera sola de que quedó cobrada: no hace falta volver a tocar.
  await expect(sheet(page).getByText("Dale de vuelto")).toContainText(money("16[,.]50"));
  expect(happened()).toBe(true);
  expect(sent).toBe(1);
  expect(await server(name)).toMatchObject({ status: "paid", payment_method: "cash" });
});

test("el corte tarda en notarse: no le dice que cobró otra persona y ve el vuelto", async ({
  page,
}) => {
  const name = `${who} lento`;
  const o = await order(name);
  await ready(o);
  await counter(page);
  await bill(page, name);
  await way(page, "Efectivo");
  await sheet(page).getByLabel("Otra cantidad").fill("20");
  // El pedido llega pagado a la pantalla antes de saber qué pasó con el cobro.
  await cutOnce(page, "POST", /\/api\/orders\/charge$/, "después", 4000);
  await confirm(page);
  await expect(sheet(page)).toContainText("Revisando si se cobró");
  await expect(sheet(page).getByText("Dale de vuelto")).toContainText(money("16[,.]50"));
});

test("otra persona cobra la cuenta que tiene abierta y se lo dicen", async ({ page }) => {
  const name = `${who} ajeno`;
  const o = await order(name);
  await counter(page);
  await bill(page, name);
  await paidElsewhere(o, "card");
  await expect(sheet(page)).toContainText(/Otra persona ya cobró \$\s?3[,.]50, con tarjeta/);
});

test("corrige una forma de pago equivocada", async ({ page }) => {
  const name = `${who} equivocado`;
  const o = await order(name);
  await paidElsewhere(o, "cash");
  await counter(page);
  await search(page, name);
  await card(page, name).getByRole("button", { name: "Corregir pago" }).tap();
  await sheet(page).getByRole("button", { name: "Transferencia" }).tap();
  await expect(card(page, name)).toContainText("Pagado por transferencia");
  expect(await server(name)).toMatchObject({ status: "paid", payment_method: "transfer" });
});

/** Un cliente pide desde la mesa con su celular; queda por confirmar. */
async function fromPhone(name: string) {
  const guest = await api<{ access_token: string }>("POST", "/api/auth/guest", {
    body: { name },
  });
  const o = await api<Placed>("POST", "/api/orders", {
    token: guest.access_token,
    body: {
      notes: "",
      mode: "dine_in",
      // Una mesa que no está en el plano: no le ocupa la mesa a nadie.
      table_label: "Barra",
      location_id: park,
      items: await humitas(1),
    },
  });
  const cancel = () =>
    api("POST", `/api/orders/mine/${o.order_id}/cancel`, { token: guest.access_token });
  return { ...o, cancel };
}

test("el cliente cancela su pedido y sale un aviso", async ({ page }) => {
  const name = `${who} arrepentido`;
  const o = await fromPhone(name);
  await counter(page);
  await expect(card(page, name)).toBeVisible();
  await o.cancel();
  await expect(page.getByText(`${name} canceló su pedido ${o.order_number}`)).toBeVisible();
  await expect(card(page, name)).toHaveCount(0);
});

test("confirma un pedido que ya no existe: la tarjeta desaparece con un aviso", async ({
  page,
}) => {
  const name = `${who} fantasma`;
  const o = await fromPhone(name);
  let gone = false;
  await page.route(/\/api\/orders$/, async (route) => {
    if (route.request().method() !== "GET" || !gone) return route.fallback();
    const response = await route.fetch();
    const list: any[] = await response.json();
    await route.fulfill({ response, json: list.filter((x) => x.order_id !== o.order_id) });
  });
  await counter(page);
  await expect(card(page, name)).toBeVisible();
  await failOnce(
    page,
    "PUT",
    /\/status$/,
    404,
    JSON.stringify({ code: "not_found", message: "Ese pedido ya no existe." }),
  );
  gone = true;
  await card(page, name).getByRole("button", { name: "Confirmar y enviar a cocina" }).tap();
  await expect(card(page, name)).toHaveCount(0);
  await expect(page.getByText(/ya no (existe|está)/i)).toBeVisible();
  // El panel vuelve a pedir la lista al cancelar: que no quede una respuesta a medias.
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await o.cancel();
});

test("toma un pedido por teléfono con nombre y celular", async ({ page }) => {
  const name = `${who} llamada`;
  await counter(page);
  await page.getByRole("button", { name: "Tomar pedido" }).tap();
  await sheet(page).getByRole("button", { name: "Agregar Humita", exact: true }).tap();
  await expect(sheet(page).getByRole("radio", { name: "Para llevar" })).toBeChecked();
  await sheet(page).getByLabel("Nombre del cliente (opcional)").fill(name);
  await sheet(page).getByLabel("Celular (opcional)").fill("099 123 4567");
  await sheet(page)
    .getByRole("button", { name: /^Enviar a la cocina/ })
    .tap();
  await expect(page.getByText(/Pedido \d+ en la cocina/)).toBeVisible();
  expect(await server(name)).toMatchObject({
    mode: "pickup",
    customer_phone: "+593991234567",
    status: "confirmed",
    location_id: park,
  });
});
