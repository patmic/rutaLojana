import { expect, type Page } from "@playwright/test";
import { api, sheet } from "./ayuda";

// La cuenta de cliente de prueba y los gestos que repiten los recorridos del cliente.

const MAIL = process.env.MAIL_URL ?? "http://localhost:8025";
export const CLAVE = "recorrido-cliente-2026";

export interface Cuenta {
  email: string;
  name: string;
  token: string;
}

/** Entra; si la cuenta aún no existe, la crea y acepta el enlace que llega a Mailpit. */
export async function cuenta(alias: string, name: string): Promise<Cuenta> {
  const email = `recorrido-${alias}@repaso.test`;
  const body = { email, password: CLAVE };
  const found = await api("POST", "/api/auth/customer/login", { body }).catch(() => null);
  if (found) return { email, name: found.name ?? name, token: found.access_token };
  await api("POST", "/api/auth/customer/register", { body });
  let text = "";
  await expect
    .poll(async () => {
      const q = encodeURIComponent(`to:${email}`);
      const list = await (await fetch(`${MAIL}/api/v1/search?query=${q}`)).json();
      const id = list.messages?.[0]?.ID;
      if (id) text = (await (await fetch(`${MAIL}/api/v1/message/${id}`)).json()).Text;
      return text;
    })
    .toContain("#/aceptar/");
  const link = text.match(/#\/aceptar\/([\w-]+)/)![1];
  const s = await api("POST", "/api/auth/customer/accept", {
    body: { token: link, name, phone: "+593991000077" },
  });
  return { email, name, token: s.access_token };
}

export const misPedidos = (c: Cuenta) => api<any[]>("GET", "/api/orders/mine", { token: c.token });
export const misReservas = (c: Cuenta) =>
  api<any[]>("GET", "/api/reservations/mine", { token: c.token });

/** Cancela lo que la cuenta dejó abierto. */
export async function limpiar(c: Cuenta) {
  for (const r of await misReservas(c))
    if (["pending", "confirmed"].includes(r.status))
      await api("POST", `/api/reservations/mine/${r.reservation_id}/cancel`, { token: c.token });
  for (const o of await misPedidos(c))
    if (o.status === "pending")
      await api("POST", `/api/orders/mine/${o.order_id}/cancel`, { token: c.token });
}

export async function entrar(page: Page, c: Cuenta) {
  const s = sheet(page);
  await s.getByLabel("Correo").fill(c.email);
  await s.getByLabel("Contraseña").fill(CLAVE);
  await s.getByRole("button", { name: "Entrar", exact: true }).tap();
}

// ---- Gestos ---------------------------------------------------------------------------------

/** Toca "+" en un plato de la carta y, si pregunta, elige. */
export async function agregar(page: Page, dish: string, choice?: string) {
  await page
    .getByRole("button", { name: new RegExp(`^Agregar (otro )?${dish}`) })
    .first()
    .tap();
  if (!choice) return;
  const s = sheet(page);
  await s.getByRole("button", { name: choice }).tap();
  await s.getByRole("button", { name: /^Agregar \$/ }).tap();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
}

export const verPedido = async (page: Page) => {
  await page.getByRole("link", { name: /Mi pedido|^Pedido \d+/ }).tap();
  await expect(page.getByRole("dialog", { name: "Tu pedido" })).toBeVisible();
};

export const cantidad = (page: Page, dish: string) =>
  page.getByRole("group", { name: `Cantidad de ${dish}` });

export const siEnviar = (page: Page) => page.getByRole("button", { name: "Sí, enviar pedido" });

/** Desde el carrito hasta la pregunta final, con su nombre si es invitado. */
export async function confirmar(page: Page, name?: string) {
  await page.getByRole("button", { name: "Enviar mi pedido" }).tap();
  if (name) await page.getByLabel("¿A nombre de quién?").fill(name);
}

export async function enviar(page: Page, name: string) {
  await confirmar(page, name);
  await siEnviar(page).tap();
  await expect(estado(page, "Enviado")).toBeVisible();
}

export const estado = (page: Page, title: string) =>
  page.getByRole("heading", { name: title, exact: true });
