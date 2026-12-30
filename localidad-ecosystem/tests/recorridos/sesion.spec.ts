import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import {
  api,
  dishes,
  enter,
  place,
  settled,
  sheet,
  staff,
  sweep,
  TENANT,
  token,
  unique,
} from "./ayuda";

// Quien trabaja entra y sale de la app todo el día, en su celular.

for (const job of ["salon", "cocina", "recepcion", "despacho"] as const)
  test(`${job}: cierra su sesión en dos toques`, async ({ page }) => {
    await enter(page, job);
    await page.getByRole("button", { name: /^Tu sesión:/ }).tap();
    await sheet(page).getByRole("button", { name: "Cerrar sesión" }).tap();
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  });

for (const job of ["salon", "cocina"] as const)
  test(`${job}: cierra su sesión desde Mi cuenta`, async ({ page }) => {
    await enter(page, job, "cuenta");
    await expect(page.getByRole("heading", { name: "Mi cuenta" })).toBeVisible();
    await page.getByRole("main").getByRole("button", { name: "Cerrar sesión" }).tap();
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  });

const capsule = (page: Page, place: string) =>
  page.getByRole("button", { name: `Trabajas en ${place}. Cambiar de local` });
const sectionsNav = (page: Page) =>
  page.getByRole("navigation", { name: "Secciones", exact: true }).last();
/** Va a una sección por la barra de abajo, o por "Más" si no está fija. */
async function go(page: Page, name: string) {
  const bar = sectionsNav(page);
  const link = bar.getByRole("link", { name: new RegExp(`${name}$`) });
  if (await link.count()) await link.tap();
  else {
    await bar.getByRole("button", { name: /Más$/ }).tap();
    await sheet(page)
      .getByRole("link", { name: new RegExp(`^${name}`) })
      .tap();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
  }
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
}

const PARK = "Local del parque";
async function parkId() {
  const list = await api<{ location_id: string; name: string }[]>(
    "GET",
    `/api/tenants/${TENANT}/locations`,
    { token: await token("admin") },
  );
  return list.find((l) => l.name === PARK)!.location_id;
}

test("el primer ingreso del día elige su local y ese día no se lo vuelven a preguntar", async ({
  page,
}) => {
  await enter(page, "salon", "", null);
  const email = (await staff("salon")).email;
  await page.evaluate((key) => localStorage.removeItem(key), `rl:panel-dia:${TENANT}:${email}`);
  await page.reload();
  const ask = page.getByRole("dialog", { name: "¿En qué local estás hoy?" });
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: PARK }).tap();
  await expect(ask).toBeHidden();
  for (const section of ["Salón", "Pedidos", "Reservas", "Premios", "Mi cuenta"]) {
    await go(page, section);
    await expect(capsule(page, PARK)).toBeInViewport();
  }
  await page.reload();
  await settled(page);
  await expect(capsule(page, PARK)).toBeInViewport();
  await expect(ask).toBeHidden();
});

test.describe("cambiar de local", () => {
  const who = unique("Sesion");
  test.afterAll(() => sweep(who));

  test("cambia de local arriba y deja de ver los pedidos del otro", async ({ page }) => {
    const park = await parkId();
    const humita = async (location?: string) => ({
      product_id: (await dishes(location)).find((d) => d.name === "Humita")!.product_id,
      quantity: 1,
      note: "",
      options: [],
    });
    const here = `${who} parque`;
    const there = `${who} principal`;
    await place(here, [await humita(park)], { location_id: park });
    await place(there, [await humita()]);
    await enter(page, "salon", "pedidos", park);
    const inKitchen = () => page.getByRole("button", { name: /^En cocina/ }).tap();
    await inKitchen();
    await expect(page.getByText(here)).toBeVisible();
    await expect(page.getByText(there)).toHaveCount(0);
    await capsule(page, PARK).tap();
    const pick = page.getByRole("dialog", { name: "¿Dónde estás trabajando?" });
    // El principal es el que no es el del parque ni "todos".
    await pick
      .getByRole("button")
      .filter({ hasNotText: new RegExp(`${PARK}|Todos los locales|Cerrar`) })
      .filter({ hasText: /\S/ })
      .first()
      .tap();
    await inKitchen();
    await expect(page.getByText(there)).toBeVisible();
    await expect(page.getByText(here)).toHaveCount(0);
  });
});

test("el celular estuvo guardado dos horas y al abrirlo sigue adentro", async ({ page }) => {
  await enter(page, "salon", "pedidos");
  await page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem("rl:admin")!);
    session.expires = Date.now() - 2 * 3_600_000;
    localStorage.setItem("rl:admin", JSON.stringify(session));
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Pedidos", level: 1 })).toBeVisible();
  await settled(page);
  await expect(page.getByRole("button", { name: "Entrar", exact: true })).toHaveCount(0);
  // La sesión quedó renovada: el servidor la acepta y no vuelve a pedir nada.
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("rl:admin")!).expires))
    .toBeGreaterThan(Date.now());
});

test("con varios puestos ve lo de todos y abre en el principal", async ({ page }) => {
  await enter(page, "varios");
  await expect(page.getByRole("heading", { name: "Salón", level: 1 })).toBeVisible();
  for (const section of ["Salón", "Pedidos", "Reservas", "Cocina", "Caja", "Premios"])
    await go(page, section);
  await go(page, "Salón");
  await page.getByRole("button", { name: /^Tu sesión:/ }).tap();
  const me = sheet(page);
  await expect(me.getByText("Mesero", { exact: true })).toHaveClass(/bg-primary/);
  for (const other of ["Recepción", "Despacho y caja"])
    await expect(me.getByText(other, { exact: true })).not.toHaveClass(/bg-primary/);
  await expect(me.getByText("Con la estrella, tu puesto principal.")).toBeVisible();
});

test("la gerencia le quita el acceso y al volver a la app sale con un aviso", async ({ page }) => {
  const admin = await token("admin");
  const email = `${unique("baja").replace(" ", "-")}@repaso.test`;
  const password = randomUUID();
  const person = { name: unique("Baja"), job: "salon", other_jobs: [], places: [] };
  const made = await api<{ user_id: string }>("POST", `/api/tenants/${TENANT}/staff`, {
    token: admin,
    body: { ...person, email, password },
  });
  const revoke = () =>
    api("PUT", `/api/tenants/${TENANT}/staff/${made.user_id}`, {
      token: admin,
      body: { ...person, is_active: false },
    });
  try {
    await page.clock.install();
    await page.goto("/admin");
    await page.getByLabel("Equipo", { exact: true }).check();
    await page.getByLabel(/correo/i).fill(email);
    await page.getByLabel("Contraseña", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar", exact: true }).tap();
    const ask = page.getByRole("dialog", { name: "¿En qué local estás hoy?" });
    await ask.getByRole("button", { name: PARK }).tap();
    await expect(ask).toBeHidden();
    await revoke();
    // Guarda el celular un rato y vuelve a mirar la app.
    await page.clock.fastForward("11:00");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByText("Tu sesión terminó. Entra de nuevo.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Entrar", exact: true })).toBeVisible();
  } finally {
    await revoke();
  }
});
