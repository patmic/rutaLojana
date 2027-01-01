import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  api,
  cutOnce,
  dishes,
  enter,
  place,
  sheet,
  sweep,
  TENANT,
  tile,
  token,
  unique,
} from "./ayuda";

// Recepción, en la puerta: el teléfono suena y hay gente esperando.

const PARK = "Local del parque";
const who = unique("Recepcion");
/** El mesero usa las mismas mesas: se turnan para no sentarse encima. */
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
test.afterEach(async () => {
  await sweep(who);
  await clear();
});
test.afterAll(() => rmSync(LOCK, { recursive: true, force: true }));

interface Booking {
  reservation_id: string;
  customer_name: string;
  customer_phone: string;
  status: string;
  table_id: string | null;
  reserved_for: string;
  notes: string;
}
const bookings = async () =>
  api<Booking[]>("GET", "/api/reservations", { token: await token("recepcion") });
const booking = async (name: string) => (await bookings()).filter((r) => r.customer_name === name);
const set = async (id: string, status: string) =>
  api("PUT", `/api/reservations/${id}/status`, {
    token: await token("recepcion"),
    body: { status },
  });
/** Cierra lo propio: una mesa que se queda sentada estorba a la prueba siguiente. */
async function clear() {
  for (const r of await bookings())
    if (
      r.customer_name.startsWith(who) &&
      !["completed", "cancelled", "no_show"].includes(r.status)
    )
      await set(r.reservation_id, r.status === "seated" ? "completed" : "cancelled");
}
const table = async (label: string) =>
  (
    await api<{ location_id: string | null; tables: { table_id: string; label: string }[] }[]>(
      "GET",
      "/api/reservations/areas",
      { token: await token("recepcion") },
    )
  )
    .filter((a) => a.location_id === park)
    .flatMap((a) => a.tables)
    .find((t) => t.label === label)!.table_id;

/** Hoy en Loja, más tantos días. */
const day = (plus: number) =>
  new Date(Date.now() + plus * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "America/Guayaquil",
  });
/** Dentro de dos días los turnos siempre son futuros. El domingo no abre: entonces, el lunes. */
const later = new Date(`${day(2)}T12:00:00-05:00`).getUTCDay() === 0 ? day(3) : day(2);
async function slots() {
  const data = await api<{ slots: { starts_at: string }[] }>(
    "GET",
    `/api/reservations/availability?date=${later}&location=${park}`,
    { token: await token("recepcion") },
  );
  return data.slots.map((s) => s.starts_at);
}
/** La reserva que otra persona ya anotó. */
const booked = async (name: string, at: string, extra: object = {}) =>
  api<Booking>("POST", "/api/reservations", {
    token: await token("recepcion"),
    body: {
      customer_name: name,
      customer_phone: "+593991234567",
      party_size: 2,
      reserved_for: at,
      notes: "",
      location_id: park,
      ...extra,
    },
  });

const agenda = (page: Page) => enter(page, "recepcion", "reservas", park);
const card = (page: Page, name: string) => page.getByRole("article").filter({ hasText: name });
const waiting = (page: Page, name: string) =>
  page.getByRole("region", { name: "Esperando mesa" }).getByRole("listitem").filter({
    hasText: name,
  });
async function form(page: Page, name: string, phone: string) {
  await page.getByRole("button", { name: "Anotar reserva" }).tap();
  const f = sheet(page);
  await f.getByLabel("Día").fill(later);
  const [first] = await slots();
  await f.getByLabel("Hora").selectOption(first!);
  await f.getByLabel("Nombre", { exact: true }).fill(name);
  await f.getByLabel("Celular", { exact: true }).fill(phone);
  return f;
}
const save = (page: Page) => sheet(page).getByRole("button", { name: "Anotar reserva" }).tap();

test("anota un grupo que espera, lo sienta en una mesa libre y la mesa queda ocupada", async ({
  page,
}) => {
  const name = `${who} grupo`;
  await enter(page, "recepcion", "salon", park);
  await page.getByRole("button", { name: "Anotar grupo" }).tap();
  await sheet(page).getByLabel("Nombre (opcional)").fill(name);
  await sheet(page).getByRole("button", { name: "Anotar grupo" }).tap();
  await waiting(page, name).getByRole("button", { name: "Sentar" }).tap();
  await sheet(page)
    .getByRole("button", { name: /^Mesa 2,/ })
    .tap();
  await expect(waiting(page, name)).toHaveCount(0);
  await expect(tile(page, "Mesa 2")).toContainText("Sentados");
  await expect(tile(page, "Mesa 2")).toContainText(name);
  const [r] = await booking(name);
  expect(r).toMatchObject({ status: "seated", table_id: await table("Mesa 2") });
});

test("marca que un grupo se fue y con Deshacer vuelve a la lista", async ({ page }) => {
  const name = `${who} impaciente`;
  await api("POST", "/api/reservations/walk-in", {
    token: await token("recepcion"),
    body: { table_id: null, location_id: park, party_size: 3, customer_name: name },
  });
  await enter(page, "recepcion", "salon", park);
  await waiting(page, name).getByRole("button", { name: "Se fue" }).tap();
  await expect(waiting(page, name)).toHaveCount(0);
  await expect.poll(async () => (await booking(name))[0]!.status).toBe("cancelled");
  await page.getByRole("button", { name: "Deshacer" }).tap();
  await expect(waiting(page, name)).toBeVisible();
  await expect.poll(async () => (await booking(name))[0]!.status).toBe("waiting");
});

test("anota por teléfono un celular al que le falta un número y se lo avisan", async ({ page }) => {
  const name = `${who} telefono`;
  await agenda(page);
  await form(page, name, "099 123 456");
  await save(page);
  await expect(
    sheet(page).getByText("Revisa el celular: le falta o le sobra un número."),
  ).toBeVisible();
  expect(await booking(name)).toHaveLength(0);
  await sheet(page).getByLabel("Celular", { exact: true }).fill("099 123 4567");
  await save(page);
  await expect(card(page, name)).toBeVisible();
  expect((await booking(name))[0]).toMatchObject({
    status: "confirmed",
    customer_phone: "+593991234567",
  });
});

test("cambia la hora de una reserva sin volver a escribir los datos", async ({ page }) => {
  const name = `${who} cambio`;
  const [first, second] = await slots();
  await booked(name, first!, { notes: "Junto a la ventana" });
  await agenda(page);
  await card(page, name).getByRole("button", { name: "Cambiar" }).tap();
  const f = sheet(page);
  await expect(f.getByLabel("Nombre", { exact: true })).toHaveValue(name);
  await expect(f.getByLabel("Celular", { exact: true })).toHaveValue(/99\D*123\D*4567/);
  await expect(f.getByLabel("Nota (opcional)")).toHaveValue("Junto a la ventana");
  await f.getByLabel("Hora").selectOption(second!);
  await f.getByRole("button", { name: "Guardar cambios" }).tap();
  await expect(page.getByText(/^Cambiada:/)).toBeVisible();
  const [r] = await booking(name);
  expect(Date.parse(r!.reserved_for)).toBe(Date.parse(second!));
  expect(r).toMatchObject({
    customer_phone: "+593991234567",
    notes: "Junto a la ventana",
    status: "confirmed",
  });
});

test("llega una reserva y su mesa está ocupada: le piden elegir otra", async ({ page }) => {
  const name = `${who} llega`;
  const [first] = await slots();
  await booked(name, first!, { table_id: await table("Mesa 2") });
  const humita = (await dishes(park)).find((d) => d.name === "Humita")!;
  await place(
    `${who} comiendo`,
    [{ product_id: humita.product_id, quantity: 1, note: "", options: [] }],
    { location_id: park, mode: "dine_in", table_label: "Mesa 2" },
  );
  // Es el día de la reserva, a su hora: el reloj del celular se pone ahí.
  await page.clock.install({ time: new Date(first!) });
  await enter(page, "recepcion", "reservas", park);
  await card(page, name).getByRole("button", { name: "Ya llegó" }).tap();
  const pick = page.getByRole("dialog", { name: "¿En qué mesa los sientas?" });
  await expect(pick).toBeVisible();
  await expect(pick.getByRole("button", { name: /^Mesa 2,/ })).toHaveCount(0);
  await pick.getByRole("button", { name: /^Mesa 3,/ }).tap();
  await expect(pick).toBeHidden();
  await expect(card(page, name)).toContainText("En la mesa desde las");
  expect((await booking(name))[0]).toMatchObject({
    status: "seated",
    table_id: await table("Mesa 3"),
  });
});

test("cancela por error una reserva y Deshacer la recupera", async ({ page }) => {
  const name = `${who} error`;
  const [first] = await slots();
  await booked(name, first!);
  await agenda(page);
  await card(page, name).getByRole("button", { name: "Cancelar" }).tap();
  await expect(card(page, name)).toHaveCount(0);
  await expect.poll(async () => (await booking(name))[0]!.status).toBe("cancelled");
  await page.getByRole("button", { name: "Deshacer" }).tap();
  await expect(card(page, name)).toBeVisible();
  await expect.poll(async () => (await booking(name))[0]!.status).toBe("confirmed");
});

test("se corta el internet al guardar y queda una sola reserva", async ({ page }) => {
  const name = `${who} corte`;
  await agenda(page);
  await form(page, name, "099 123 4567");
  const happened = await cutOnce(page, "POST", /\/api\/reservations$/, "después");
  await save(page);
  await expect(sheet(page).getByRole("alert")).toContainText("Se cortó el internet");
  expect(happened()).toBe(true);
  await save(page);
  await expect(page.getByText(/^Anotada para el/)).toBeVisible();
  await expect(card(page, name)).toHaveCount(1);
  expect(await booking(name)).toHaveLength(1);
});
