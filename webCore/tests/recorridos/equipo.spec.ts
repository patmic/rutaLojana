import { expect, test, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  api,
  enter,
  item,
  kitchen,
  orders,
  place,
  settled,
  sheet,
  status,
  sweep,
  TENANT,
  token,
  unique,
  type Job,
} from "./ayuda";

// Dos personas en el mismo puesto, cada una con su celular, sobre los mismos pedidos.

const who = unique("Equipo");
const made: { user_id: string; name: string; job: Job }[] = [];
const team = `/api/tenants/${TENANT}/staff`;
test.afterAll(async () => {
  await sweep(who);
  for (const { user_id, name, job } of made)
    await api("PUT", `${team}/${user_id}`, {
      token: await token("admin"),
      body: { name, job, is_active: false, password: null },
    });
});

/** Otra persona del mismo puesto. Es siempre la misma cuenta, para no llenar el equipo. */
async function colleague(name: string, job: Job) {
  const email = `equipo-${name.toLowerCase().replace(/\W/g, "-")}@${TENANT}.test`;
  const password = randomUUID();
  const admin = { token: await token("admin") };
  const old = (await api<any[]>("GET", team, admin)).find((x) => x.email === email);
  const s = old
    ? await api("PUT", `${team}/${old.user_id}`, {
        ...admin,
        body: { name, job, is_active: true, password },
      })
    : await api("POST", team, { ...admin, body: { email, password, name, job } });
  made.push({ user_id: s.user_id, name, job });
  const session = await api("POST", "/api/auth/login", {
    body: { email, password, profile: "despacho" },
  });
  return session.access_token as string;
}
const state = async (id: string) => (await orders()).find((o) => o.order_id === id)!.kitchen_status;
async function other(browser: Browser, job: Job, section = ""): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await enter(page, job, section);
  return page;
}
const card = (page: Page, name: string) => page.getByRole("article").filter({ hasText: name });

test("dos cocineros: el segundo ve quién lo empezó y no lo repite", async ({ page }) => {
  const rosa = await colleague("Rosa Prueba", "cocina");
  const name = `${who} cocina`;
  const o = await place(name, [await item("Humita")]);
  await enter(page, "cocina", "cocina");
  await expect(card(page, name)).toBeVisible();
  await api("PUT", `/api/orders/${o.order_id}/kitchen`, {
    token: rosa,
    body: { kitchen_status: "preparing", from: "queued" },
  });
  // Sin tocar nada, deja de estar por hacer, y en Preparando dice quién lo tiene.
  await expect(card(page, name)).toHaveCount(0);
  await page.getByRole("button", { name: /^Preparando/ }).tap();
  await expect(card(page, name)).toContainText("Lo prepara Rosa Prueba");
});

test("con la pantalla atrasada, un toque no devuelve a la cocina lo que ya está listo", async () => {
  const rosa = await colleague("Rosa Lista", "cocina");
  const o = await place(`${who} atrasado`, [await item("Humita")]);
  for (const [from, to] of [
    ["queued", "preparing"],
    ["preparing", "ready"],
  ])
    await api("PUT", `/api/orders/${o.order_id}/kitchen`, {
      token: rosa,
      body: { kitchen_status: to, from },
    });
  // El otro todavía lo ve por hacer y toca Empezar.
  await expect(
    api("PUT", `/api/orders/${o.order_id}/kitchen`, {
      token: await token("cocina"),
      body: { kitchen_status: "preparing", from: "queued" },
    }),
  ).rejects.toMatchObject({
    code: "already_moved",
    message: expect.stringContaining("Rosa Lista"),
  });
  expect(await state(o.order_id)).toBe("ready");
  // La misma persona, repitiendo porque se quedó sin respuesta, no recibe un error.
  await api("PUT", `/api/orders/${o.order_id}/kitchen`, {
    token: rosa,
    body: { kitchen_status: "ready", from: "preparing" },
  });
});

test("dos meseros: lo que toma uno lo ve el otro, y cobran una sola vez", async ({
  page,
  browser,
}) => {
  const ana = await colleague("Ana Prueba", "salon");
  const name = `${who} salon`;
  await enter(page, "salon");
  const second = await other(browser, "salon");
  const o = await api("POST", "/api/orders", {
    token: ana,
    body: { notes: "", mode: "pickup", customer_name: name, items: [await item("Humita")] },
  });
  for (const p of [page, second]) await expect(card(p, name)).toContainText("Lo tomó Ana Prueba");
  // Los dos lo cobran al mismo tiempo.
  const pay = { order_ids: [o.order_id], payment_method: "cash" };
  const tries = await Promise.allSettled([
    api("POST", "/api/orders/charge", { token: ana, body: pay }),
    api("POST", "/api/orders/charge", { token: await token("salon"), body: pay }),
  ]);
  expect(tries.filter((t) => t.status === "fulfilled")).toHaveLength(1);
  for (const p of [page, second]) await expect(card(p, name)).toContainText("Pagado en efectivo");
  await second.context().close();
});

for (const width of [360, 390])
  test(`un pedido pagado de dos formas no ensancha la pantalla a ${width} px`, async ({ page }) => {
    const name = `${who} ancho ${width}`;
    const o = await place(name, [await item("Humita", 2)]);
    const half = Math.round(o.total * 50) / 100;
    await api("POST", "/api/orders/charge", {
      token: await token("salon"),
      body: {
        order_ids: [o.order_id],
        payments: [
          { method: "cash", amount: half },
          { method: "transfer", amount: Math.round((o.total - half) * 100) / 100 },
        ],
      },
    });
    await page.setViewportSize({ width, height: 800 });
    for (const [job, section] of [
      ["salon", ""],
      ["salon", "pedidos"],
      ["despacho", "pedidos"],
    ] as const) {
      await page.context().clearCookies();
      await page.addInitScript(() => localStorage.removeItem("recorrido"));
      await enter(page, job, section);
      await settled(page);
      if (section === "") await expect(card(page, name)).toContainText("Pagado");
      const wide = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        innerWidth,
        document.querySelector("nav.fixed")!.getBoundingClientRect().width,
      ]);
      expect(wide).toEqual([width, width, width]);
    }
    await kitchen(o.order_id, "preparing");
    await kitchen(o.order_id, "ready");
    await kitchen(o.order_id, "delivered");
  });
