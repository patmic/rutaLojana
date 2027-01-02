import { expect, test, type Page } from "@playwright/test";

// Quien llega desde TikTok o Instagram, o con un teléfono lento: el mapa va en 2D, no se carga
// nada de más y una ventana ofrece abrir la app en el navegador del teléfono.

const TIKTOK =
  "Mozilla/5.0 (Linux; Android 13; SM-A135M; wv) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 musical_ly_2024 BytedanceWebview/d8a21c6";
const INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) " +
  "Mobile/22A3354 Instagram 350.0.0.0";

const door = (page: Page) => page.getByRole("dialog", { name: "¿Cómo quieres verla?" });
const map = (page: Page) => page.getByRole("region", { name: "Mapa de la ruta" });
const where = (page: Page) =>
  page
    .locator(".rl-flat-world")
    .first()
    .evaluate((el) => {
      const { a, e, f } = new DOMMatrix(getComputedStyle(el).transform);
      return { a, e, f };
    });
/** Espera a que el mapa se quede quieto. */
async function still(page: Page) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await where(page));
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
}

test.describe("desde TikTok", () => {
  test.use({ userAgent: TIKTOK });

  test("la ventana sale al terminar la animación, se cierra de inmediato y no se repite", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(door(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("#entrada")).toHaveCount(0);
    await door(page).getByRole("button", { name: "Cerrar" }).tap({ timeout: 3000 });
    await expect(door(page)).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-lite", "");

    await page.reload();
    await expect(map(page)).toBeVisible();
    await page.waitForTimeout(2500);
    await expect(door(page)).toBeHidden();
    // La guía del QR tampoco se encima: espera a otra visita.
    await expect(page.getByText("Tu QR está en esta esquina")).toBeHidden();

    await page.getByRole("button", { name: "Abrir en el navegador" }).tap();
    await expect(door(page)).toBeVisible();
  });

  test("si no se puede salir de TikTok, explica cómo y la app sigue abierta", async ({ page }) => {
    await page.goto("/");
    await door(page).getByRole("button", { name: "Abrir en Chrome" }).tap();
    const help = page.getByRole("dialog", { name: "Ábrela en Chrome" });
    await expect(help).toContainText("toca los tres puntos de arriba");
    await help.getByRole("button", { name: "Seguir aquí" }).tap();
    await expect(map(page)).toBeVisible();
  });

  test("el mapa va en 2D y el 3D solo se descarga si lo piden", async ({ page }) => {
    const heavy: string[] = [];
    page.on("request", (r) => /RouteMap|openfreemap\.org/.test(r.url()) && heavy.push(r.url()));
    await page.goto("/");
    await door(page).getByRole("button", { name: "Seguir aquí" }).tap();
    await expect(page.locator(".rl-flat img").first()).toBeAttached();
    await page.waitForTimeout(1500);
    expect(heavy).toEqual([]);
    await page.getByRole("button", { name: "Ver en 3D" }).tap();
    await expect.poll(() => heavy.length).toBeGreaterThan(0);
    // Este navegador no dibuja en 3D: se queda el 2D, sin pantalla vacía.
    await expect(page.locator(".rl-flat img").first()).toBeAttached();
    await page.getByRole("button", { name: "Volver al mapa 2D" }).tap();
    await expect(page.getByRole("button", { name: "Ver en 3D" })).toBeVisible();
  });

  test("mueve el mapa, lo acerca, toca una parada y ve toda la ruta", async ({ page, context }) => {
    await page.goto("/");
    await door(page).getByRole("button", { name: "Seguir aquí" }).tap();
    await expect(door(page)).toBeHidden();
    await still(page);
    const finger = await context.newCDPSession(page);
    const touch = (type: string, ...touchPoints: { x: number; y: number }[]) =>
      finger.send("Input.dispatchTouchEvent", { type, touchPoints } as never);

    const start = await where(page);
    await touch("touchStart", { x: 200, y: 300 });
    for (let i = 1; i <= 8; i++) await touch("touchMove", { x: 200 - i * 12, y: 300 + i * 6 });
    await touch("touchEnd");
    await still(page);
    const moved = await where(page);
    expect(moved.e).toBeLessThan(start.e - 80);
    expect(moved.f).toBeGreaterThan(start.f + 40);
    expect(moved.a).toBeCloseTo(start.a, 5);

    await touch("touchStart", { x: 170, y: 300 }, { x: 220, y: 300 });
    for (let i = 1; i <= 8; i++)
      await touch("touchMove", { x: 170 - i * 8, y: 300 }, { x: 220 + i * 8, y: 300 });
    await touch("touchEnd");
    await still(page);
    expect((await where(page)).a).toBeGreaterThan(moved.a * 1.5);

    await page.getByRole("button", { name: "Ver toda la ruta" }).tap();
    await still(page);
    for (const n of [1, 4, 7, 9, 12])
      await expect(
        map(page).getByRole("button", { name: new RegExp(`^Parada ${n}:`) }),
      ).toBeInViewport();
    const stop = map(page).getByRole("button", { name: /^Parada 5:/ });
    await stop.tap();
    await expect(stop).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("li[data-id] article[data-selected]")).toBeInViewport();

    await page.getByRole("button", { name: "Regresar a la parada" }).tap();
    // La cámara llega a la parada elegida, a la distancia de siempre.
    await expect.poll(async () => (await where(page)).a).toBeCloseTo(1, 2);
    await expect(stop).toBeInViewport();
  });

  test("al pasar las fichas, el mapa lleva a cada parada", async ({ page }) => {
    await page.goto("/");
    await door(page).getByRole("button", { name: "Seguir aquí" }).tap();
    await still(page);
    const before = await where(page);
    const row = page.locator("ul:has(> li[data-id])");
    await row.evaluate((ul) =>
      ul.scrollTo({ left: ul.scrollLeft + ul.children[1]!.clientWidth + 10 }),
    );
    const second = map(page).getByRole("button", { name: /^Parada 2:/ });
    await expect(second).toHaveAttribute("aria-pressed", "true");
    await still(page);
    await expect(second).toBeInViewport();
    expect(await where(page)).not.toEqual(before);
  });

  test("abre un negocio sin cargar a sus vecinos, ve la carta, reserva y premios, y vuelve", async ({
    page,
  }) => {
    await page.goto("/#/n/tamal-lojano");
    await door(page).getByRole("button", { name: "Seguir aquí" }).tap();
    const site = page.frameLocator("iframe:not([inert])");
    await expect(site.locator("html")).toHaveAttribute("data-lite", "");
    await expect(site.locator("canvas")).toHaveCount(0);
    await site.getByRole("button", { name: /Ver la carta/ }).tap();
    await expect(site.locator("#lo-nuestro h3").first()).toBeInViewport();
    await expect(site.getByText("Te esperamos").first()).toBeAttached();
    await page.waitForTimeout(2500);
    await expect(page.locator("iframe")).toHaveCount(1);
    await site.getByRole("link", { name: "Reservar" }).last().tap();
    await expect(site.getByRole("heading", { name: "Reserva tu mesa" })).toBeVisible();
    await site.getByRole("link", { name: "Premios" }).last().tap();
    await expect(site.getByRole("heading", { name: "Tus premios" })).toBeVisible();
    await site.getByRole("button", { name: "Volver a Ruta Lojana" }).tap();
    await expect(page.locator("iframe")).not.toBeInViewport();
    await expect(map(page)).toBeVisible();
  });

  test("toca Ver la carta antes de que cargue, y llega igual", async ({ page }) => {
    await page.route(/\/mfe\/(catalog|promos)\/.*\.js/, async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      await route.continue();
    });
    await page.goto("/#/n/tamal-lojano");
    await door(page).getByRole("button", { name: "Seguir aquí" }).tap();
    const site = page.frameLocator("iframe:not([inert])");
    await site.getByRole("button", { name: /Ver la carta/ }).tap();
    const menu = site.locator("#lo-nuestro");
    const top = async () => Math.round((await menu.boundingBox())!.y);
    // Llega aunque todavía no haya platos, y ahí sigue cuando aparecen.
    await expect.poll(top).toBeLessThan(70);
    await expect(menu.locator("h3").first()).not.toBeAttached();
    await expect(menu.locator("h3").first()).toBeInViewport({ timeout: 20_000 });
    await page.waitForTimeout(1000);
    expect(Math.abs((await top()) - 56)).toBeLessThan(3);
    // Si la persona baja, la página no la devuelve.
    await page.mouse.move(195, 500);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(800);
    expect(await top()).toBeLessThan(-300);
  });

  test("pide en la versión ligera y el pedido se abre completo", async ({ page }) => {
    await page.goto("/#/n/tamal-lojano");
    await door(page).getByRole("button", { name: "Seguir aquí" }).tap();
    const site = page.frameLocator("iframe:not([inert])");
    await site
      .getByRole("button", { name: /^Agregar/ })
      .first()
      .tap();
    await site
      .getByRole("dialog")
      .getByRole("button", { name: /^Agregar \$/ })
      .tap();
    await site.locator(".order-pill").tap();
    const order = site.getByRole("dialog", { name: "Tu pedido" });
    await expect(order).toBeVisible();
    const box = (await order.boundingBox())!;
    await expect.poll(async () => (await order.boundingBox())!.y).toBeLessThan(1);
    expect(box.width).toBe(390);
    await order.getByRole("button", { name: "Cerrar el pedido" }).tap();
    await expect(order).toBeHidden();
  });
});

test.describe("desde Instagram en iPhone", () => {
  test.use({ userAgent: INSTAGRAM });
  test("explica cómo abrirla en Safari", async ({ page }) => {
    await page.goto("/");
    await door(page).getByRole("button", { name: "Abrir en Safari" }).tap();
    await expect(page.getByRole("dialog", { name: "Ábrela en Safari" })).toContainText("Instagram");
  });
});

test("desde Chrome no sale la ventana ni cambia la versión", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Tu QR está en esta esquina")).toBeVisible({ timeout: 20_000 });
  await expect(door(page)).toBeHidden();
  await expect(page.locator("html")).not.toHaveAttribute("data-lite", "");
  await expect(page.getByRole("button", { name: "Ver en 3D" })).toHaveCount(0);
});

test("un teléfono que ya se notó lento abre ligero, sin ventana", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("rl:lento", String(Date.now())));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-lite", "");
  await expect(page.locator(".rl-flat img").first()).toBeAttached();
  await expect(page.getByRole("button", { name: "Ver en 3D" })).toBeVisible();
  await expect(door(page)).toBeHidden();
});

test("si el mapa 3D se traba, pasa a la versión ligera sin recargar", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".rl-map")).toBeVisible();
  await page.waitForFunction(() => !document.getElementById("entrada"));
  // Este navegador no dibuja en 3D: se hace de un mapa que ya cargó y de un equipo que no da más.
  await page.evaluate(() => {
    dispatchEvent(new Event("rl:mapa-3d"));
    setInterval(() => {
      const until = performance.now() + 120;
      while (performance.now() < until);
    }, 130);
  });
  await expect(page.locator("html")).toHaveAttribute("data-lite", "", { timeout: 25_000 });
  expect(await page.evaluate(() => localStorage.getItem("rl:lento"))).not.toBeNull();
});
