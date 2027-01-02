import { expect, test, type Page } from "@playwright/test";

// El icono de la ruta es el marcador de cada parada y cambia con el tono del mapa.

const icon = (page: Page) =>
  page.getByRole("button", { name: /^Parada 1:/ }).locator(".rl-pin-badge img");
const quiet = (page: Page) =>
  page.addInitScript(() => {
    localStorage.setItem("rl:lento", String(Date.now()));
    localStorage.setItem("rl:guia-qr", "true");
  });

test("cada parada lleva el icono de su ruta y su número, de día y de noche", async ({ page }) => {
  await quiet(page);
  await page.goto("/");
  await expect(icon(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: /^Parada 1:/ }).locator(".rl-pin-drop")).toHaveText(
    "1",
  );
  const before = await icon(page).getAttribute("src");
  await page.getByRole("button", { name: /^Modo (nocturno|de día)$/ }).click();
  await expect(icon(page)).not.toHaveAttribute("src", before!);
});

test("en computadora se inicia la ruta desde el mapa", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Iniciar ruta" }).click({ timeout: 20_000 });
  await expect(page.getByRole("region", { name: "Recorrido" })).toContainText("Parada 1 de");
  await context.close();
});

test("sin votos van las estrellas vacías", async ({ page }) => {
  await page.route("**/api/public/ratings**", (r) => r.fulfill({ json: [] }));
  await page.goto("/");
  await expect(page.getByText("Sin calificaciones").first()).toBeAttached({ timeout: 20_000 });
});

test("de la parada 1 a la 7 el mapa va directo y las vecinas esperan a que se quede quieto", async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  await quiet(page);
  await page.goto("/");
  const seventh = page.getByRole("button", { name: /^Parada 7:/ });
  await expect(seventh).toBeAttached({ timeout: 20_000 });
  await seventh.dispatchEvent("click");
  await expect(seventh).toHaveAttribute("aria-pressed", "true");
  const card = page.locator(".stop-card[data-selected]");
  await expect(card).toContainText("7");
  await expect(card).toBeInViewport({ ratio: 0.95 });
  // Al llegar sigue elegida: la fila no se quedó en una del camino.
  await page.waitForTimeout(1200);
  await expect(seventh).toHaveAttribute("aria-pressed", "true");
  await context.close();
});

for (const [where, viewport] of [
  ["el celular", { width: 390, height: 844 }],
  ["la computadora", { width: 1600, height: 900 }],
] as const)
  test(`en ${where} las fichas tienen el horario y los botones a la misma altura`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await quiet(page);
    await page.goto("/");
    await expect(page.locator(".stop-card").nth(5)).toBeAttached({ timeout: 20_000 });
    const cards = await page.locator(".stop-card:not([data-selected])").evaluateAll((all) =>
      all.map((card) => {
        const box = card.getBoundingClientRect();
        const row = card.querySelector("a")!.parentElement!.getBoundingClientRect();
        const facts = [...card.querySelectorAll("button > span")]
          .map((x) => x.getBoundingClientRect())
          .filter((r) => r.height > 0);
        const last = facts.at(-1)!;
        return {
          name: card.querySelector("strong")!.getBoundingClientRect().top - box.top,
          facts: Math.round(facts[1]!.top - box.top),
          above: Math.round(row.top - last.bottom),
          below: Math.round(box.bottom - row.bottom),
        };
      }),
    );
    for (const c of cards) {
      expect(c).toEqual(cards[0]);
      expect(Math.abs(c.above - c.below)).toBeLessThanOrEqual(1);
    }
    if (viewport.width > 1400) {
      const panel = (await page.getByRole("complementary", { name: "Panel" }).boundingBox())!;
      expect(Math.abs(panel.width - (viewport.width * 2) / 7)).toBeLessThan(1);
    }
    await context.close();
  });
