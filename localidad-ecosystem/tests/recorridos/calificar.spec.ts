import { expect, test } from "@playwright/test";
import { api, kitchen, status, sweep, token, visit } from "./ayuda";
import {
  agregar,
  confirmar,
  cuenta,
  entrar,
  estado,
  limpiar,
  misPedidos,
  siEnviar,
  verPedido,
} from "./cuenta";

// Después de comer: los platos, el local y el trato, de a poco y sin obligar.

const NAME = "Recorrido Califica";
test.afterAll(() => sweep(NAME));

test("le ofrece calificar sola, la deja para más tarde y la termina", async ({ page }) => {
  const c = await cuenta("califica", NAME);
  await limpiar(c);
  await visit(page);
  await agregar(page, "Humita");
  await verPedido(page);
  await page.getByText("Pasar a retirar").tap();
  await confirmar(page);
  await siEnviar(page).tap();
  await entrar(page, c);
  await expect(estado(page, "Enviado")).toBeVisible();
  const o = (await misPedidos(c)).find((x) => x.status === "pending");
  await status(o.order_id, "confirmed");
  for (const s of ["preparing", "ready", "delivered"]) await kitchen(o.order_id, s);
  // Con el pedido en pantalla: le cobran, y la app le ofrece calificar.
  await status(o.order_id, "paid", { payment_method: "cash" });

  const s = page.locator("dialog.rl-sheet[open]");
  await expect(s.getByRole("heading", { name: "¿Qué tal la comida?" })).toBeVisible();
  const dish = s.getByRole("group", { name: /^Califica Humita/ });
  await dish.getByRole("button", { name: "4 estrellas" }).tap();
  await expect(dish.getByRole("button", { name: "4 estrellas" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Toca fuera sin querer: pregunta, y seguir la deja donde estaba.
  await page.touchscreen.tap(195, 20);
  const ask = page.getByRole("alertdialog", { name: "¿Lo dejas para más tarde?" });
  await ask.getByRole("button", { name: "Seguir calificando" }).tap();
  await expect(ask).toHaveCount(0);
  await expect(s.getByRole("heading", { name: "¿Qué tal la comida?" })).toBeVisible();

  // La X es dejarlo para después, sin preguntas. Y no insiste al recargar.
  await s.getByRole("button", { name: "Cerrar", exact: true }).tap();
  await expect(s).toHaveCount(0);
  await page.reload();
  const open = page.getByRole("button", { name: "Calificar", exact: true }).first();
  await expect(open).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(s).toHaveCount(0);

  await open.tap();
  await expect(dish.getByRole("button", { name: "4 estrellas" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await s.getByRole("button", { name: "Siguiente" }).tap();
  await expect(s.getByRole("heading", { name: "¿Y el local?" })).toBeVisible();
  await s.getByRole("button", { name: "5 estrellas" }).tap();
  await s.getByLabel(/¿Qué te gustó\?/).fill("Muy rico todo");
  await s.getByRole("button", { name: "Siguiente" }).tap();

  await expect(s.getByRole("heading", { name: "¿Cómo te trataron?" })).toBeVisible();
  // Quién atendió está guardado, no a la vista.
  const team = s.getByText("Mesero", { exact: true });
  await expect(team).toBeHidden();
  await s.getByText("Ver quién te atendió").tap();
  await expect(team).toBeVisible();
  await expect(s.getByText(/@/)).toHaveCount(0);
  await s.getByRole("button", { name: "5 estrellas" }).tap();
  await s.getByRole("button", { name: "Terminar" }).tap();
  await expect(s).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cambiar mi calificación" }).first()).toBeVisible();

  const mine = await api<any[]>("GET", "/api/orders/mine/ratings", { token: c.token });
  expect(mine.find((r) => r.order_id === o.order_id)?.stars).toBe(5);
  expect(mine.find((r) => !r.order_id && !r.product_id)).toMatchObject({
    stars: 5,
    comment: "Muy rico todo",
  });
  // Con un solo voto, la gerencia no ve la nota de cada persona: sabría quién fue.
  const seen = await api("GET", "/api/orders/reviews", { token: await token("admin") });
  expect(seen.service.count).toBeGreaterThan(0);
  for (const p of seen.service.people) if (p.count < 3) expect(p.average).toBeNull();
});
