import type { Invoice } from "@localidad/api-sdk";
import { Button, buttonClass, TextField } from "@localidad/design-system";
import { validTaxId } from "@localidad/site-kit";
import { ReceiptText, TicketPercent } from "lucide-react";

const blank: Invoice = { id_number: "", name: "", email: "" };

/** Lo que no todos usan: el cupón y la factura. Cerrado son dos botones y no estorba. */
export function Extras({
  coupon,
  onCoupon,
  invoice,
  onInvoice,
  email,
  name,
}: {
  /** null: no lo ha abierto. */
  coupon: string | null;
  onCoupon: (code: string | null) => void;
  invoice: Invoice | null;
  onInvoice: (i: Invoice | null) => void;
  email?: string;
  name?: string;
}) {
  const wrong = !!invoice && invoice.id_number.length >= 10 && !validTaxId(invoice.id_number);
  return (
    <div className="grid gap-4">
      {(coupon === null || !invoice) && (
        <div className="grid gap-2.5 min-[24rem]:grid-cols-2">
          {coupon === null && (
            <button
              type="button"
              className={buttonClass("secondary", "md", "px-3")}
              onClick={() => onCoupon("")}
            >
              <TicketPercent aria-hidden="true" className="size-5 shrink-0" /> Tengo un cupón
            </button>
          )}
          {!invoice && (
            <button
              type="button"
              className={buttonClass("secondary", "md", "px-3")}
              onClick={() => onInvoice({ ...blank, name: name ?? "", email: email ?? "" })}
            >
              <ReceiptText aria-hidden="true" className="size-5 shrink-0" /> Quiero factura
            </button>
          )}
        </div>
      )}
      {coupon !== null && (
        <div className="grid gap-1">
          <TextField
            label="Tu cupón"
            hint="Te lo descuentan al cobrar, si tu pedido cumple la promoción."
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={30}
            value={coupon}
            onChange={(e) => onCoupon(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
          />
          <Button
            variant="ghost"
            size="sm"
            className="-mx-2 justify-self-start px-2"
            onClick={() => onCoupon(null)}
          >
            Quitar cupón
          </Button>
        </div>
      )}
      {invoice && (
        <fieldset className="grid gap-3 rounded-card border border-line p-4">
          <legend className="px-1 font-bold">Datos para tu factura</legend>
          <TextField
            label="Cédula o RUC"
            hint={wrong ? "Ese número no es válido. Revísalo." : undefined}
            inputMode="numeric"
            autoComplete="off"
            maxLength={13}
            value={invoice.id_number}
            onChange={(e) =>
              onInvoice({ ...invoice, id_number: e.target.value.replace(/\D/g, "") })
            }
          />
          <TextField
            label="Nombre o razón social"
            autoComplete="name"
            maxLength={120}
            value={invoice.name}
            onChange={(e) => onInvoice({ ...invoice, name: e.target.value })}
          />
          <TextField
            label="Correo donde la recibes"
            type="email"
            autoComplete="email"
            maxLength={160}
            value={invoice.email}
            onChange={(e) => onInvoice({ ...invoice, email: e.target.value })}
          />
          <Button
            variant="ghost"
            size="sm"
            className="-mx-2 justify-self-start px-2"
            onClick={() => onInvoice(null)}
          >
            No necesito factura
          </Button>
        </fieldset>
      )}
    </div>
  );
}

/** Lista para enviarse, o por qué no. */
export const invoiceProblem = (i: Invoice | null) =>
  !i
    ? undefined
    : !validTaxId(i.id_number)
      ? "Revisa la cédula o el RUC de tu factura"
      : !i.name.trim()
        ? "Falta el nombre de tu factura"
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.email.trim())
          ? "Falta el correo de tu factura"
          : undefined;
