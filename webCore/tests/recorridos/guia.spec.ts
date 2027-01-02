import { expect, test, type Browser, type Page } from "@playwright/test";
import { api } from "./ayuda";
import { CLAVE, cuenta } from "./cuenta";

// La ruta a pie o en vehículo, la guía desde donde está la persona y el mismo recorrido seguido en
// la computadora y en el teléfono.

type Point = { longitude: number; latitude: number };
const PARQUE: Point = { longitude: -79.2005, latitude: -3.9965 };

const quiet = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem("rl:lento", String(Date.now()));
    localStorage.setItem("rl:guia-qr", "true");
  });
const guide = (page: Page) => page.getByRole("region", { name: "Cómo llegar a la parada" });
const header = (page: Page) => page.getByRole("button", { name: /paradas,/ }).first();
const mode = (page: Page, name: "Ir a pie" | "Ir en vehículo") =>
  page.getByRole("button", { name });

/** Las paradas de la ruta que se abre primero, con su ubicación. */
async function stops() {
  const routes = await api<any[]>("GET", "/api/public/routes");
  const sites = new Map(
    (await api<any[]>("GET", "/api/public/sites")).map((s) => [s.tenant_id, s]),
  );
  return routes[0].stops.map((s: any) => sites.get(s.tenant_id)).filter(Boolean) as (Point & {
    tenant_id: string;
  })[];
}

test.describe("en el teléfono", () => {
  test.use({ geolocation: PARQUE, permissions: ["geolocation"] });

  test("el modo cambia el camino y los tiempos, y se recuerda", async ({ page }) => {
    await quiet(page);
    await page.goto("/");
    await expect(mode(page, "Ir a pie")).toHaveAttribute("aria-pressed", "true", {
      timeout: 20_000,
    });
    await expect(header(page)).toContainText("a pie");
    const line = page.locator(".rl-flat-walk:not(.rl-flat-guide) polyline").last();
    const before = await line.getAttribute("points");
    const selected = await page.locator(".stop-card[data-selected]").getAttribute("aria-label");

    await mode(page, "Ir en vehículo").tap();
    await expect(header(page)).toContainText("en vehículo");
    expect(await line.getAttribute("points")).not.toBe(before);
    // Cambiar el modo no lo saca de la parada en la que iba.
    await expect(page.locator(".stop-card[data-selected]")).toHaveAttribute(
      "aria-label",
      selected!,
    );

    await page.reload();
    await expect(header(page)).toContainText("en vehículo", { timeout: 20_000 });
    await mode(page, "Ir a pie").tap();
    await expect(header(page)).toContainText("a pie");
    expect(await line.getAttribute("points")).toBe(before);
  });

  test("guía hasta la primera parada, avisa al llegar y sigue con la siguiente", async ({
    page,
    context,
  }) => {
    const [first] = await stops();
    await quiet(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Iniciar" }).tap({ timeout: 20_000 });
    await expect(guide(page)).toContainText(/En \d+ m, |Sigue \d+ m/);
    await expect(guide(page)).toContainText(/a pie, faltan/);
    await expect(page.locator(".rl-flat-guide")).toBeVisible();
    await expect(page.getByRole("img", { name: "Estás aquí" })).toBeInViewport();
    const far = await guide(page).textContent();

    // A unos metros de la puerta.
    await context.setGeolocation({
      longitude: first!.longitude + 0.0001,
      latitude: first!.latitude,
    });
    await expect(guide(page)).toContainText("Llegaste a");
    expect(far).not.toContain("Llegaste");

    await page.getByRole("button", { name: "Siguiente" }).tap();
    await expect(guide(page)).toContainText(/En \d+ m, |Sigue \d+ m/);

    await page.getByRole("button", { name: "Terminar el recorrido" }).tap();
    await expect(guide(page)).toBeHidden();
    await expect(page.locator(".rl-flat-guide")).toHaveCount(0);
  });

  test("si se sale del camino, busca otro", async ({ page, context }) => {
    await quiet(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Iniciar" }).tap({ timeout: 20_000 });
    await expect(guide(page)).toContainText(/faltan/);
    const points = () =>
      page
        .locator(".rl-flat-guide polyline")
        .last()
        .getAttribute("points")
        .catch(() => "");
    const before = await points();
    // Cinco cuadras al sur: el camino anterior ya no sirve.
    await page.waitForTimeout(4200);
    await context.setGeolocation({ longitude: -79.2012, latitude: -4.0012 });
    await expect.poll(points).not.toBe(before);
    await expect(guide(page)).toContainText(/faltan/);
  });

  test("lejos de Loja lo dice, y la ruta se puede ver igual", async ({ page, context }) => {
    await context.setGeolocation({ longitude: -78.49, latitude: -0.18 });
    await quiet(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Iniciar" }).tap({ timeout: 20_000 });
    await expect(guide(page)).toContainText("Estás lejos de la ruta");
    await page.getByRole("button", { name: "Siguiente" }).tap();
    await expect(page.getByText(/^(Parada )?2 de \d+/)).toBeVisible();
  });
});

test("la bienvenida del QR no interrumpe a quien ya empezó la ruta", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("rl:lento", String(Date.now()));
    sessionStorage.setItem("rl:recorrido", "true");
  });
  await page.goto("/");
  const next = page.getByRole("button", { name: "Siguiente" });
  await expect(next).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#entrada")).toHaveCount(0);
  // Más de lo que tarda en salir la bienvenida.
  await page.waitForTimeout(2500);
  await expect(page.getByText("Tu QR está en esta esquina")).toBeHidden();
  await next.tap();
});

test("sin permiso de ubicación explica qué falta y el recorrido sigue", async ({ page }) => {
  await quiet(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Iniciar" }).tap({ timeout: 20_000 });
  await expect(guide(page)).toContainText("Permite tu ubicación");
  await expect(guide(page).getByRole("button", { name: "Permitir" })).toBeVisible();
  await page.getByRole("button", { name: "Siguiente" }).tap();
  await expect(page.getByText(/^(Parada )?2 de \d+/)).toBeVisible();
});

// ---- La misma ruta en dos equipos ------------------------------------------------------------

async function device(browser: Browser, email: string, desktop: boolean, late = 0) {
  const context = await browser.newContext(
    desktop
      ? { viewport: { width: 1366, height: 768 }, isMobile: false, hasTouch: false }
      : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  );
  const session = await api("POST", "/api/auth/customer/login", {
    body: { email, password: CLAVE },
  });
  const page = await context.newPage();
  await quiet(page);
  await page.addInitScript(
    (s) =>
      localStorage.setItem("rl:cliente", JSON.stringify({ ...s, expires: Date.now() + 3_600_000 })),
    session,
  );
  if (late)
    await page.route("**/api/me/journey", async (route) => {
      if (route.request().method() === "GET") await new Promise((r) => setTimeout(r, late));
      await route.continue();
    });
  await page.goto("/");
  return page;
}

test("la ruta que empieza en la computadora se continúa en el teléfono, y avanzan juntas", async ({
  browser,
}, info) => {
  // Una cuenta por copia: dos corridas a la vez se moverían la ruta entre sí.
  const { email, token } = await cuenta(`guia-${info.parallelIndex}`, "Recorrido Guía");
  // Lo que quedó de una corrida anterior.
  const [old] = await api<any[]>("GET", "/api/me/journey", { token });
  if (old) {
    const { updated_at: _, ...rest } = old;
    await api("PUT", "/api/me/journey", { token, body: { ...rest, active: false } });
  }

  const pc = await device(browser, email, true);
  await pc.getByRole("button", { name: "Iniciar ruta" }).click({ timeout: 20_000 });
  const tour = pc.getByRole("region", { name: "Recorrido" });
  await tour.getByRole("button", { name: "Siguiente" }).click();
  await expect(tour).toContainText("Parada 2 de");
  const second = (await stops())[1]!.tenant_id;
  const saved = async () => (await api<any[]>("GET", "/api/me/journey", { token }))[0];
  await expect.poll(saved).toMatchObject({ active: true, stop_id: second });

  const phone = await device(browser, email, false);
  const offer = phone.getByRole("region", { name: "Ruta empezada" });
  await expect(offer).toContainText("parada 2 de", { timeout: 20_000 });
  await offer.getByRole("button", { name: "Continuar", exact: true }).tap();
  await expect(phone.getByText(/^(Parada )?2 de \d+/)).toBeVisible();

  // El teléfono avanza y la computadora lo sigue, sin tocarla.
  await phone.getByRole("button", { name: "Siguiente" }).tap();
  await expect(tour).toContainText("Parada 3 de", { timeout: 15_000 });

  // Terminarla en uno la termina en los dos.
  await phone.getByRole("button", { name: "Terminar el recorrido" }).tap();
  await expect(tour).toBeHidden({ timeout: 15_000 });
  await pc.context().close();
  await phone.context().close();
});

test("el recorrido de una persona es solo suyo", async () => {
  await expect(api("GET", "/api/me/journey")).rejects.toMatchObject({ status: 401 });
});

test("una ruta ya terminada no cierra la que se acaba de empezar", async ({ browser }, info) => {
  const { email, token } = await cuenta(`guia-vieja-${info.parallelIndex}`, "Recorrido Guía");
  const [first] = await stops();
  await api("PUT", "/api/me/journey", {
    token,
    body: {
      route_id: (await api<any[]>("GET", "/api/public/routes"))[0].route_id,
      stops: [],
      stop_id: first!.tenant_id,
      travel: "foot",
      active: false,
      device: "otro",
    },
  });
  // La respuesta de la cuenta llega tarde, cuando la persona ya tocó Iniciar.
  const pc = await device(browser, email, true, 3000);
  await pc.getByRole("button", { name: "Iniciar ruta" }).click({ timeout: 20_000 });
  const tour = pc.getByRole("region", { name: "Recorrido" });
  await expect
    .poll(async () => (await api<any[]>("GET", "/api/me/journey", { token }))[0]?.active)
    .toBe(true);
  await expect(tour).toContainText("Parada 1 de");
  await pc.context().close();
});

test("continuar retoma la parada de ahora, aunque el otro equipo haya avanzado", async ({
  browser,
}, info) => {
  const { email, token } = await cuenta(`guia-tarde-${info.parallelIndex}`, "Recorrido Guía");
  const all = await stops();
  const route_id = (await api<any[]>("GET", "/api/public/routes"))[0].route_id;
  const at = (i: number) =>
    api("PUT", "/api/me/journey", {
      token,
      body: {
        route_id,
        stops: [],
        stop_id: all[i]!.tenant_id,
        travel: "foot",
        active: true,
        device: "otro",
      },
    });
  await at(1);
  const phone = await device(browser, email, false);
  const offer = phone.getByRole("region", { name: "Ruta empezada" });
  await expect(offer).toContainText("parada 2 de", { timeout: 20_000 });
  await at(4);
  await offer.getByRole("button", { name: "Continuar", exact: true }).tap();
  await expect(phone.getByText(/^(Parada )?5 de \d+/)).toBeVisible();
  await phone.waitForTimeout(1500);
  expect((await api<any[]>("GET", "/api/me/journey", { token }))[0].stop_id).toBe(
    all[4]!.tenant_id,
  );
  await phone.context().close();
});
