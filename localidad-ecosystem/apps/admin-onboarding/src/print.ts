import { money, type Order } from "@localidad/api-sdk";
import { longDate, read, time, write } from "@localidad/site-kit";
import { useState } from "react";
import { sum } from "./floor";

const PRINTER = "rl:impresora";
/** Si este equipo tiene una impresora de tickets. Sin ella, los botones de imprimir estorban. */
export function usePrinter() {
  const [on, setOn] = useState(() => read<boolean>(PRINTER) ?? false);
  const set = (v: boolean) => {
    setOn(v);
    write(PRINTER, v);
  };
  return [on, set] as const;
}

/** Línea del papel: texto a la izquierda y, si hay, valor a la derecha. */
type Row =
  { text: string; value?: string; style?: "title" | "big" | "strong" | "small" | "center" } | "---";

// 72 mm: el ancho útil de un rollo de 80 mm. En una de 58 mm la impresora lo reduce.
const css = `@page{size:80mm auto;margin:3mm}*{box-sizing:border-box;margin:0}
body{width:72mm;font:13px/1.35 system-ui,sans-serif;color:#000;background:#fff}
p{display:flex;gap:6px;justify-content:space-between;overflow-wrap:anywhere}
p span+span{white-space:nowrap}.title{font-size:18px;font-weight:700;justify-content:center;text-align:center}
.big{font-size:22px;font-weight:800;line-height:1.15}.strong{font-weight:700;font-size:15px}
.small{font-size:11px;padding-left:16px}.center{justify-content:center;text-align:center}
hr{border:0;border-top:1px dashed #000;margin:6px 0}`;

/** Imprime en la impresora que tenga el equipo, sin salir de la pantalla. */
function printRows(title: string, rows: Row[]) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.append(frame);
  const doc = frame.contentDocument!;
  doc.title = title;
  const style = doc.createElement("style");
  style.textContent = css;
  doc.head.append(style);
  for (const row of rows) {
    if (row === "---") {
      doc.body.append(doc.createElement("hr"));
      continue;
    }
    // Todo entra como texto: una nota del cliente nunca es HTML.
    const p = doc.createElement("p");
    if (row.style) p.className = row.style;
    for (const part of [row.text, row.value]) {
      if (part === undefined) continue;
      const span = doc.createElement("span");
      span.textContent = part;
      p.append(span);
    }
    doc.body.append(p);
  }
  const page = frame.contentWindow!;
  page.addEventListener("afterprint", () => setTimeout(() => frame.remove()));
  page.focus();
  page.print();
}

const whereIs = (o: Order) =>
  o.mode === "dine_in" ? (o.table_label ?? "En el local") : "PARA LLEVAR";

/** Para la cocina: letra grande y sin precios. */
export function printTicket(o: Order) {
  printRows(`Comanda ${o.order_number}`, [
    { text: `Pedido ${o.order_number}`, style: "title" },
    { text: whereIs(o), style: "title" },
    { text: `${o.customer_name}, ${time(o.confirmed_at ?? o.created_at)}`, style: "center" },
    ...(o.scheduled_for
      ? [
          {
            text: `Para el ${longDate(o.scheduled_for)}, ${time(o.scheduled_for)}`,
            style: "strong" as const,
          },
        ]
      : []),
    "---",
    ...o.items.flatMap((i): Row[] => [
      { text: `${i.quantity} × ${i.name}`, style: "big" },
      ...(i.options.length ? [{ text: i.options.map((x) => x.choice).join(", ") }] : []),
      ...(i.note ? [{ text: `** ${i.note}`, style: "strong" as const }] : []),
    ]),
    ...(o.notes ? (["---", { text: o.notes, style: "strong" }] as Row[]) : []),
  ]);
}

/** Para el cliente: la cuenta de uno o varios pedidos. */
export function printBill(orders: Order[], business: string) {
  const [first] = orders;
  if (!first) return;
  const currency = first.currency;
  const items = orders.flatMap((o) => o.items);
  const discount = sum(orders.map((o) => o.discount));
  const total = sum(orders.map((o) => o.total));
  const invoice = orders.find((o) => o.invoice)?.invoice;
  printRows(`Cuenta ${first.order_number}`, [
    { text: business, style: "title" },
    ...(first.location_name ? [{ text: first.location_name, style: "center" as const }] : []),
    {
      text: `${whereIs(first)}, ${new Date().toLocaleString("es-EC", { timeZone: "America/Guayaquil", dateStyle: "short", timeStyle: "short" })}`,
      style: "center",
    },
    {
      text: `${orders.length > 1 ? "Pedidos" : "Pedido"} ${orders.map((o) => o.order_number).join(", ")}`,
      style: "center",
    },
    "---",
    ...items.flatMap((i): Row[] => [
      { text: `${i.quantity} × ${i.name}`, value: money(i.quantity * i.unit_price, currency) },
      ...(i.options.length
        ? [{ text: i.options.map((x) => x.choice).join(", "), style: "small" as const }]
        : []),
    ]),
    "---",
    ...(discount > 0
      ? ([
          { text: "Subtotal", value: money(sum([total, discount]), currency) },
          { text: "Descuento", value: `−${money(discount, currency)}` },
        ] as Row[])
      : []),
    { text: "TOTAL", value: money(total, currency), style: "big" },
    ...(invoice
      ? (["---", { text: `Factura: ${invoice.name}` }, { text: invoice.id_number }] as Row[])
      : []),
    "---",
    { text: "Gracias por su visita", style: "center" },
    { text: "Este papel no es una factura", style: "center" },
  ]);
}
