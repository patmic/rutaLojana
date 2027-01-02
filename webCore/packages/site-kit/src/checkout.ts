import type { Invoice } from "@localidad/api-sdk";
import { read, write } from "./store";

const couponKey = (tenantId: string) => `rl:cupon:${tenantId}`;
const INVOICE = "rl:factura";

/** El cupón que copió de una promoción: aparece ya escrito en su pedido. */
export const savedCoupon = (tenantId: string) => read<string>(couponKey(tenantId)) ?? "";
export const saveCoupon = (tenantId: string, code: string | null) =>
  write(couponKey(tenantId), code || null);

/** Los datos de su factura, para no escribirlos cada vez. Se quedan en este equipo. */
export function savedInvoice(): Invoice | null {
  const i = read<Partial<Invoice>>(INVOICE);
  return i && typeof i.id_number === "string" && i.name && i.email ? (i as Invoice) : null;
}
export const saveInvoice = (invoice: Invoice | null) => write(INVOICE, invoice);

/** Revisa una cédula o un RUC mientras se escribe. El servidor lo vuelve a revisar. */
export function validTaxId(id: string) {
  if (!/^(\d{10}|\d{13})$/.test(id)) return false;
  const province = Number(id.slice(0, 2));
  if ((province < 1 || province > 24) && province !== 30) return false;
  if (id.length === 13) return !id.endsWith("000");
  const sum = [...id.slice(0, 9)].reduce((n, c, i) => {
    const d = Number(c) * (i % 2 ? 1 : 2);
    return n + (d > 9 ? d - 9 : d);
  }, 0);
  return (10 - (sum % 10)) % 10 === Number(id[9]);
}
