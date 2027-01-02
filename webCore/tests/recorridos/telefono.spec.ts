import { expect, test, type Page } from "@playwright/test";
import {
  enter,
  item,
  kitchen,
  orders,
  place,
  settled,
  sheet,
  status,
  sweep,
  tile,
  unique,
  visit,
} from "./ayuda";

// Lo que se encontró usando la app desde el teléfono.

const who = unique("Telefono");
test.afterEach(() => sweep(who));

const site = (page: Page) => page.frameLocator("iframe:not([inert])");
const serve = async (id: string) => {
  for (const s of ["preparing", "ready", "delivered"]) await kitchen(id, s);
};

test("pagaron y comieron: el salón pregunta si ya se fueron y desocupa la mesa", async ({
  page,
}) => {
  const o = await place(who, [await item("Humita")], { mode: "dine_in", table_label: "Barra 9" });
  await serve(o.order_id);
  await status(o.order_id, "paid", { payment_method: "cash" });
  const ask = page.getByRole("listitem").filter({ hasText: "¿Ya se fueron de Barra 9?" });
  await enter(page, "salon", "salon");
  await expect(tile(page, "Barra 9")).toContainText("Ya pagó");
  await expect(ask).toHaveCount(0);

  // De madrugada, esos minutos pasan al siguiente día de trabajo y el panel pregunta otra vez.
  const today = page.getByRole("dialog", { name: "¿En qué local estás hoy?" });
  await page.addLocatorHandler(today, () =>
    today.getByRole("button", { name: "Local principal" }).tap(),
  );
  // Cuarenta minutos después.
  await page.clock.install({ time: Date.now() + 40 * 60_000 });
  await page.reload();
  await settled(page);
  const more = page.getByRole("button", { name: /^Ver \d+ más por atender/ });
  if (await more.isVisible()) await more.tap();
  await ask.getByRole("button", { name: "Siguen aquí" }).tap();
  await expect(ask).toHaveCount(0);
  await expect(tile(page, "Barra 9")).toContainText("¿Ya se fueron?");
  await page.clock.fastForward("16:00");
  await ask.getByRole("button", { name: "Desocupar" }).tap();
  await expect(tile(page, "Barra 9")).toHaveCount(0);
  await page.getByRole("button", { name: "Deshacer" }).tap();
  await expect(tile(page, "Barra 9")).toContainText("¿Ya se fueron?");

  // También desde la mesa, sin esperar a que pregunte.
  await tile(page, "Barra 9").tap();
  await sheet(page).getByRole("button", { name: "Desocupar mesa" }).tap();
  await expect(tile(page, "Barra 9")).toHaveCount(0);
  expect((await orders()).find((x) => x.order_id === o.order_id)!.still_seated).toBe(false);
});

for (const [job, section, tab] of [
  ["cocina", "cocina", "Por hacer"],
  ["salon", "pedidos", "En cocina"],
] as const)
  test(`en ${section}, baja por un pedido largo y sigue viendo de quién es`, async ({ page }) => {
    const plates = await Promise.all(
      ["Humita", "Tigrillo", "Repe", "Café"].flatMap((n) =>
        [1, 2, 3].map((i) => item(n, i, `Sin cebolla, con ají aparte, para la persona ${i}`)),
      ),
    );
    const o = await place(who, plates);
    await enter(page, job, section);
    await page
      .getByRole("group", { name: /^Pedidos/ })
      .getByRole("button", { name: tab })
      .tap();
    const card = page.getByRole("article").filter({ hasText: who });
    const head = card.locator(".pin-head");
    await expect(head).toContainText(String(o.order_number));
    // A media lista: el título está entero a la vista, debajo de las pestañas.
    await card.evaluate((e) =>
      scrollTo(0, scrollY + e.getBoundingClientRect().top + e.clientHeight / 2 - innerHeight / 2),
    );
    const tabs = (await page.getByRole("group", { name: /^Pedidos/ }).boundingBox())!;
    const at = (await head.boundingBox())!;
    expect((await card.boundingBox())!.y).toBeLessThan(at.y - 20);
    expect(at.y).toBeGreaterThanOrEqual(tabs.y + tabs.height - 1);
    expect(at.y).toBeLessThan(tabs.y + tabs.height + 24);
    const seen = await head.evaluate((e) => {
      const b = e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    });
    expect(seen).toBe(true);
    // Al volver al principio se suelta y queda otra vez en su sitio.
    // Se mide de una vez y se repite: un pedido nuevo de otra persona mueve la lista.
    await expect
      .poll(() =>
        card.evaluate((e) => {
          scrollTo(0, scrollY + e.getBoundingClientRect().top - 300);
          const title = e.querySelector(".pin-head")!.getBoundingClientRect();
          return Math.abs(title.top - e.getBoundingClientRect().top);
        }),
      )
      .toBeLessThan(4);
  });

test("con la lista arriba, atrás la baja y deja el mapa", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("rl:guia-qr", "true"));
  await page.goto("/#/n/tamal-lojano");
  await expect(site(page).getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
  await site(page).getByRole("button", { name: "Volver a Ruta Lojana" }).tap();
  const list = page.locator(".dock [data-scroller]");
  await page.getByRole("button", { name: "Subir la lista" }).tap();
  await expect(list).not.toHaveAttribute("inert");
  await page.goBack();
  await expect(list).toHaveAttribute("inert");
  await expect(page).toHaveURL(/#\/mapa$/);
  // Bajada a mano, ese paso ya no estorba: atrás sale del mapa a la primera.
  await page.getByRole("button", { name: "Subir la lista" }).tap();
  await page.getByRole("button", { name: "Bajar la lista" }).tap();
  await expect(list).toHaveAttribute("inert");
  await expect.poll(() => page.evaluate(() => !!history.state?.list)).toBe(false);
  await page.goBack();
  await expect(page).toHaveURL(/#\/n\/tamal-lojano/);
});

test("en ninguna ficha se salen los botones, ni con nombres larguísimos", async ({ page }) => {
  const long = "Asociación de Productoras de Cecina, Tamales y Dulces Tradicionales de Loja";
  await page.route("**/api/public/sites", async (route) => {
    const res = await route.fetch();
    const sites = await res.json();
    await route.fulfill({
      response: res,
      json: sites.map((s: any, i: number) => (i % 2 ? { ...s, display_name: long } : s)),
    });
  });
  for (const width of [360, 412, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator(".stop-card").nth(5)).toBeAttached({ timeout: 20_000 });
    await page.evaluate(() => document.fonts.ready);
    const out = await page.locator(".stop-card").evaluateAll((cards) =>
      cards
        .filter((c) => {
          const b = c.getBoundingClientRect();
          return [...c.querySelectorAll("a, strong")].some((e) => {
            const x = e.getBoundingClientRect();
            return (
              x.width > 0 && (x.bottom > b.bottom - 4 || x.top < b.top || x.right > b.right - 4)
            );
          });
        })
        .map((c) => c.getAttribute("aria-label")),
    );
    expect(out, `a ${width} px`).toEqual([]);
    // Con un nombre corto, el rubro sigue a la vista.
    const kind = page.locator(".stop-card").first().locator("strong + span");
    const box = (await page.locator(".stop-card").first().boundingBox())!;
    expect((await kind.boundingBox())!.x).toBeLessThan(box.x + box.width);
  }
});

test.describe(() => {
  test.use({ viewport: { width: 412, height: 839 }, deviceScaleFactor: 2.625 });
  test("las páginas vecinas ya tienen sus fotos, y el desplazamiento es del teléfono", async ({
    page,
  }) => {
    await page.goto("/#/n/tamal-lojano");
    await expect(site(page).getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
    const photos = () =>
      page.locator("iframe").evaluateAll((frames) =>
        frames.map((f) => {
          const all = [...(f as HTMLIFrameElement).contentDocument!.querySelectorAll("img")];
          return all.length > 1 && all.every((i) => i.complete && i.naturalWidth > 0);
        }),
      );
    await expect.poll(photos, { timeout: 30_000 }).toEqual([true, true, true]);
    // Y del tamaño de un celular, no el de una computadora.
    const sizes = await site(page)
      .locator("img[srcset]")
      .evaluateAll((all) => all.map((i) => (i as HTMLImageElement).currentSrc.slice(-6)));
    expect(sizes.filter((x) => !/^-[sm]/.test(x))).toEqual([]);
    const snap = await site(page)
      .locator("html")
      .evaluate((e) => getComputedStyle(e).scrollSnapType);
    expect(snap).toBe("none");
  });
});

test("en el celular, de la carta a premios también hay un fundido", async ({ page }) => {
  await visit(page);
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    (window as any).fades = 0;
    document.startViewTransition = ((cb: any) => {
      (window as any).fades++;
      return start(cb);
    }) as any;
  });
  const go = (name: string) =>
    page.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name }).tap();
  await go("Reservar");
  await expect(page.getByRole("heading", { name: "Reserva tu mesa" })).toBeVisible();
  await go("Carta");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => (window as any).fades)).toBe(2);
});
