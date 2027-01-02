import { expect, test, type Page } from "@playwright/test";
import { api, left, status, sweep, token, unique, visit } from "./ayuda";
import { agregar, enviar, verPedido } from "./cuenta";

// La app en una computadora, con el mapa al lado. Y lo que el pedido recuerda y olvida.

const names: string[] = [];
test.afterAll(() => sweep(...names));

test.describe("en computadora", () => {
  test.use({ viewport: { width: 1600, height: 900 }, isMobile: false, hasTouch: false });

  const panel = (page: Page) => page.locator(".side-panel");
  const site = (page: Page) => page.frameLocator("iframe:not([inert])");
  async function open(page: Page) {
    await page.goto("/#/n/tamal-lojano");
    await expect(site(page).getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
  }
  const wide = async (page: Page) => {
    await page.getByRole("button", { name: "Ampliar a toda la pantalla" }).click();
    await expect.poll(async () => (await panel(page).boundingBox())!.width).toBe(1600);
  };

  /** Volver y los botones del panel: un par, a la misma altura y a la misma distancia del borde. */
  const even = (page: Page) =>
    expect(async () => {
      const back = site(page).getByRole("button", { name: "Volver a Ruta Lojana" });
      const l = (await back.boundingBox())!;
      const r = (await page.locator(".site-controls").boundingBox())!;
      expect(Math.abs(l.x - (1600 - r.x - r.width))).toBeLessThan(2);
      expect(Math.abs(l.y - r.y)).toBeLessThan(2);
      expect(Math.abs(l.height - r.height)).toBeLessThan(2);
    }).toPass({ timeout: 10_000 });

  test("las secciones van al centro, y al bajar dejan sitio al nombre", async ({ page }) => {
    await open(page);
    await wide(page);
    const nav = (await site(page).locator("header nav").boundingBox())!;
    expect(Math.abs(nav.x + nav.width / 2 - 800)).toBeLessThan(2);
    await even(page);
    const pair = (await page.locator(".site-controls").boundingBox())!;
    // Al bajar se corren a la derecha, hasta quedar junto a la cápsula, y el nombre entra completo.
    await site(page).locator("#lo-nuestro").scrollIntoViewIfNeeded();
    const tabs = site(page).locator("header nav");
    await expect
      .poll(async () => {
        const b = (await tabs.boundingBox())!;
        return pair.x - b.x - b.width;
      })
      .toBeLessThan(40);
    const name = site(page).locator("header a span").first();
    await expect.poll(() => name.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
    const title = (await name.boundingBox())!;
    expect(title.x + title.width).toBeLessThan((await tabs.boundingBox())!.x);
    // Cambia de sección y la marca termina debajo de la elegida.
    const tab = site(page).locator("header nav").getByRole("link", { name: "Premios" });
    await tab.click();
    await expect(site(page).getByRole("heading", { name: "Tus premios" })).toBeVisible();
    await expect
      .poll(async () => {
        const mark = (await site(page).locator("header nav > span").boundingBox())!;
        return Math.abs(mark.x - (await tab.boundingBox())!.x);
      })
      .toBeLessThan(2);
  });

  test("una página que tarda en arrancar igual se entera de que la están viendo", async ({
    page,
  }) => {
    // Más de lo que la app espera antes de mostrarla sin que haya avisado.
    await page.route(/\/assets\/shell\/bootstrap-.*\.js/, async (route) => {
      await new Promise((r) => setTimeout(r, 5000));
      await route.continue();
    });
    await open(page);
    await wide(page);
    await even(page);
  });

  test("escondido desde toda la pantalla se va entero, y asomado se puede ampliar", async ({
    page,
  }) => {
    await open(page);
    await wide(page);
    // Lo más angosto que llega a estar mientras todavía se ve: si se achica antes de irse, salta.
    const narrowest = await page.evaluate(async () => {
      const el = document.querySelector<HTMLElement>(".side-panel")!;
      document.querySelector<HTMLElement>('[aria-label="Esconder el panel"]')!.click();
      let min = Infinity;
      await new Promise<void>((done) => {
        const look = () => {
          const b = el.getBoundingClientRect();
          if (b.right <= 2) return done();
          min = Math.min(min, b.width);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      return min;
    });
    expect(narrowest).toBe(1600);
    await expect.poll(async () => (await panel(page).boundingBox())!.width).toBeLessThan(700);
    await page.mouse.move(3, 300);
    await expect.poll(async () => (await panel(page).boundingBox())!.x).toBe(0);
    await wide(page);
  });

  test("escondido sigue escondido al cambiar de local, y sale si se pide abrir uno", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Esconder el panel" }).click();
    const shown = page.getByRole("button", { name: "Mostrar el panel" });
    await expect(shown).toBeVisible();
    await page.mouse.move(1000, 300);
    const card = page.locator(".stop-card[data-selected]");
    const first = await card.getAttribute("aria-label");
    // Con la flecha y con un punto del mapa.
    await page
      .getByRole("button", { name: /^Parada (siguiente|anterior)$/ })
      .and(page.locator(":enabled"))
      .first()
      .click();
    await expect(card).not.toHaveAttribute("aria-label", first!);
    await page.locator(".rl-pin:not([data-selected])").first().dispatchEvent("click");
    await page.waitForTimeout(1500);
    await expect(shown).toBeVisible();
    await expect(panel(page)).not.toBeInViewport();

    await card.getByRole("link", { name: "Premios" }).click();
    await expect(shown).toHaveCount(0);
    await expect.poll(async () => (await panel(page).boundingBox())!.x).toBe(0);
    await expect(site(page).getByRole("heading", { name: "Tus premios" })).toBeVisible();
  });
});

test("se arrepiente y vacía el pedido de una vez", async ({ page }) => {
  await visit(page, "Mesa 4");
  await agregar(page, "Humita");
  await verPedido(page);
  await page.getByRole("button", { name: "Vaciar" }).tap();
  await page.getByRole("button", { name: "Conservarlo" }).tap();
  await expect(page.getByText("Sin enviar")).toBeVisible();
  await page.getByRole("button", { name: "Vaciar" }).tap();
  await page.getByRole("button", { name: "Sí, vaciarlo" }).tap();
  await expect(page.getByText("Tu pedido está vacío")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: /Mi pedido/ })).toHaveCount(0);
});

test("deja la app abierta y al otro día ya no está en la Mesa 4", async ({ page }) => {
  await page.clock.install();
  await visit(page, "Mesa 4");
  await agregar(page, "Humita");
  await verPedido(page);
  const pedido = page.getByRole("region", { name: "Pedido sin enviar" });
  await expect(pedido.getByText("Mesa 4")).toBeVisible();
  await page.clock.fastForward("12:00:00");
  await page
    .getByRole("button", { name: /^Más|Agregar uno|\+/ })
    .first()
    .tap();
  await expect(pedido.getByText("Mesa 4")).toHaveCount(0);
  // Y el letrero va primero: el recorrido queda para cuando no se encuentra.
  await page.getByText("Servirme aquí").tap();
  await page.getByText("Sí, ya estoy aquí").tap();
  await expect(page.getByRole("button", { name: "Escanear el código de mi mesa" })).toBeVisible();
  await page.getByRole("button", { name: "Buscar mi mesa en el local" }).tap();
  await expect(page.getByRole("button", { name: /^Mesa 4/ }).last()).toBeVisible();
});

test("paga y sigue en su mesa; cuando se la desocupan, la app la olvida", async ({ page }) => {
  const name = unique("Vuelve");
  names.push(name);
  await visit(page, "Mesa 4");
  await agregar(page, "Tigrillo");
  await verPedido(page);
  await enviar(page, name);
  const o = (await api<any[]>("GET", "/api/orders", { token: await token("salon") })).find(
    (x) => x.customer_name === name,
  );
  await status(o.order_id, "confirmed");
  for (const s of ["preparing", "ready", "delivered"])
    await api("PUT", `/api/orders/${o.order_id}/kitchen`, {
      token: await token("cocina"),
      body: { kitchen_status: s },
    });
  await expect(page.getByRole("heading", { name: "Entregado, falta pagar" })).toBeVisible();
  await status(o.order_id, "paid", { payment_method: "cash" });
  await expect(page.getByText("Tu pedido está vacío")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar el pedido" }).tap();
  await agregar(page, "Humita");
  await verPedido(page);
  const pedido = page.getByRole("region", { name: "Pedido sin enviar" });
  // Después de pagar se antojó de algo más: sigue sentado ahí.
  await expect(pedido.getByText("Mesa 4")).toBeVisible();
  await page.getByRole("button", { name: "Vaciar" }).tap();
  await page.getByRole("button", { name: "Sí, vaciarlo" }).tap();
  await left([o.order_id]);
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Cerrar el pedido" }).tap();
  await agregar(page, "Humita");
  await verPedido(page);
  await expect(pedido).toBeVisible();
  await expect(pedido.getByText("Mesa 4")).toHaveCount(0);
});
