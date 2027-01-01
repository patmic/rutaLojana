import { expect, test, type Page } from "@playwright/test";
import {
  api,
  enter,
  item,
  kitchen,
  orders,
  place,
  sheet,
  status,
  sweep,
  token,
  unique,
  visit,
} from "./ayuda";
import { cuenta, entrar, limpiar, misReservas, type Cuenta } from "./cuenta";

// Llega alguien y muestra su QR, sin decir a qué viene. Y los cupones: reclamados en la app, o
// dados en el local a quien no la usa.

const names: string[] = [];
const promos: string[] = [];
const who = (name: string) => {
  const n = unique(name);
  names.push(n);
  return n;
};
test.afterAll(async () => {
  await sweep(...names);
  const admin = { token: await token("admin") };
  for (const id of promos) await api("DELETE", `/api/promos/${id}`, admin);
});

/** Una promoción con cupón, hecha por la gerencia. */
async function promo(extra: object = {}) {
  const code = `R${Date.now().toString(36)}${promos.length}`.toUpperCase();
  const p = await api("POST", "/api/promos", {
    token: await token("admin"),
    body: {
      title: `Recorrido ${code}`,
      description: "",
      kind: "percentage",
      discount_value: 20,
      coupon_code: code,
      coupon_limit: null,
      starts_at: new Date(Date.now() - 60_000).toISOString(),
      ends_at: new Date(Date.now() + 3_600_000).toISOString(),
      is_active: true,
      animation: "fade",
      ...extra,
    },
  });
  promos.push(p.promotion_id);
  return p as { promotion_id: string; coupon_code: string; title: string };
}

const pass = async (c: Cuenta) =>
  (await api("POST", "/api/me/loyalty/code", { token: c.token })).code as string;

/** El pedido que hace la persona en su app, para llevar. */
const asks = async (c: Cuenta, dish = "Humita") =>
  api("POST", "/api/orders", {
    token: c.token,
    body: { notes: "", mode: "pickup", items: [await item(dish, 2)] },
  });

async function books(c: Cuenta) {
  const day = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Guayaquil",
  });
  const free = await api("GET", `/api/reservations/availability?date=${day}`, { token: c.token });
  const slot = free.slots.find((s: any) => s.available >= 2);
  return api("POST", "/api/reservations", {
    token: c.token,
    body: {
      reserved_for: slot.starts_at,
      party_size: 2,
      customer_phone: "+593991000077",
      notes: "",
      table_id: null,
    },
  });
}

async function reads(page: Page, code: string) {
  await page.getByRole("button", { name: "Leer QR" }).tap();
  const s = sheet(page);
  await s.getByLabel("Código de 6 números").fill(code);
  await s.getByRole("button", { name: "Buscar" }).tap();
  return s;
}

test("con un solo QR salen su reserva y su pedido, y el mesero se lo entrega", async ({ page }) => {
  const c = await cuenta("qr", "Recorrido Con Las Dos");
  names.push(c.name);
  await limpiar(c);
  // Lo que dejó sin entregar una corrida que se cortó.
  for (const x of await orders())
    if (x.customer_name === c.name && x.status === "paid" && x.kitchen_status === "ready")
      await kitchen(x.order_id, "delivered");
  await books(c);
  const o = await asks(c);
  await status(o.order_id, "confirmed");
  await kitchen(o.order_id, "preparing");
  await kitchen(o.order_id, "ready");
  // Ya pagado y sin entregar: antes no salía, y es justo quien viene a retirar.
  await status(o.order_id, "paid", { payment_method: "cash" });

  await enter(page, "salon");
  const s = await reads(page, await pass(c));
  await expect(s.getByRole("heading", { name: c.name, exact: true })).toBeVisible();
  await expect(s.getByRole("status").first()).toContainText("1 reserva y 1 pedido");
  await expect(s.getByRole("region", { name: "Su reserva" })).toBeVisible();
  const order = s.getByRole("region", { name: "Su pedido" });
  await order.getByRole("button", { name: "Entregado", exact: true }).tap();
  await expect
    .poll(async () => (await orders()).find((x) => x.order_id === o.order_id)!.kitchen_status)
    .toBe("delivered");
  await limpiar(c);
});

test("recepción ve las dos cosas, y cobrar le queda al mesero", async ({ page }) => {
  const c = await cuenta("recibe", "Recorrido En La Puerta");
  names.push(c.name);
  await limpiar(c);
  await books(c);
  const o = await asks(c);
  await status(o.order_id, "confirmed");
  await enter(page, "recepcion");
  const s = await reads(page, await pass(c));
  await expect(s.getByRole("status").first()).toContainText("1 reserva y 1 pedido");
  await expect(s.getByText(`Pedido ${o.order_number}`)).toBeVisible();
  await expect(s.getByRole("button", { name: "Cobrar" })).toHaveCount(0);
  await limpiar(c);
  expect((await misReservas(c)).filter((r) => r.status === "confirmed")).toHaveLength(0);
});

test("reclama el cupón en la app y el mesero lo descuenta sin que lo pida", async ({
  page,
  browser,
}) => {
  const c = await cuenta("cupon", "Recorrido Con Cupón");
  names.push(c.name);
  await limpiar(c);
  const p = await promo();
  await visit(page);
  const card = page.getByRole("article").filter({ hasText: p.title });
  await card.scrollIntoViewIfNeeded();
  await card.getByRole("button", { name: "Reclamar cupón" }).tap();
  await entrar(page, c);
  await expect(card.getByRole("status")).toContainText("Es tuyo");

  const o = await asks(c);
  await status(o.order_id, "confirmed");
  const context = await browser.newContext();
  const panel = await context.newPage();
  await enter(panel, "salon");
  const ticket = panel.getByRole("article").filter({ hasText: c.name });
  await ticket.getByRole("button", { name: "Cobrar" }).tap();
  const s = sheet(panel);
  await expect(s.getByText(`Tiene el cupón ${p.coupon_code}`)).toBeVisible();
  await s.getByRole("button", { name: /^Descontar/ }).tap();
  await expect(s.getByText(`Cupón ${p.coupon_code} descontado`)).toBeVisible();
  const now = (await orders()).find((x) => x.order_id === o.order_id)!;
  expect(now.total).toBeCloseTo(o.total * 0.8, 2);
  await status(o.order_id, "paid", { payment_method: "cash" });

  // Es uno por persona: en el siguiente pedido ya no le sale, ni se lo pueden volver a dar.
  const again = await asks(c);
  await status(again.order_id, "confirmed");
  await expect(
    api("POST", "/api/orders/coupons/apply", {
      token: await token("salon"),
      body: { order_ids: [again.order_id], promotion_id: p.promotion_id },
    }),
  ).rejects.toMatchObject({ code: "coupon_used" });
  await page.reload();
  await expect(card.getByText("Ya usaste este cupón")).toBeVisible();
  await context.close();
});

test("un abuelito que no usa la app recibe su cupón al pagar, y se puede quitar", async ({
  page,
}) => {
  const p = await promo({ kind: "fixed_amount", discount_value: 1 });
  const name = who("Don Segundo");
  const o = await place(name, [await item("Humita", 2)]);
  await enter(page, "salon");
  await page
    .getByRole("article")
    .filter({ hasText: name })
    .getByRole("button", { name: "Cobrar" })
    .tap();
  const s = sheet(page);
  await s.getByRole("button", { name: "Usar un cupón" }).tap();
  const row = s.getByRole("listitem").filter({ hasText: p.title });
  await row.getByRole("button", { name: "Usar" }).tap();
  await expect(s.getByText(`Cupón ${p.coupon_code} descontado`)).toBeVisible();
  const total = async () => (await orders()).find((x) => x.order_id === o.order_id)!.total;
  expect(await total()).toBeCloseTo(o.total - 1, 2);
  await s.getByRole("button", { name: "Quitar" }).tap();
  await expect.poll(total).toBeCloseTo(o.total, 2);
  await expect(s.getByRole("button", { name: "Usar un cupón" })).toBeVisible();
});

test("el último cupón es de una sola persona, aunque lo pidan a la vez", async () => {
  const p = await promo({ coupon_limit: 1 });
  const people = await Promise.all([
    cuenta("ultimo-a", "Última A"),
    cuenta("ultimo-b", "Última B"),
  ]);
  const results = await Promise.allSettled(
    people.map((c) =>
      api("POST", "/api/orders/coupons/mine", {
        token: c.token,
        body: { promotion_id: p.promotion_id },
      }),
    ),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
  expect(lost.reason.code).toBe("coupon_gone");
});
