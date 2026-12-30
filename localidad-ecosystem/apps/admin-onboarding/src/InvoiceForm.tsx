import type { ApiClient, Invoice, Order } from "@localidad/api-sdk";
import { Button, Notice, TextField, toast, useAction } from "@localidad/design-system";
import { Copy } from "lucide-react";
import { useState } from "react";

/** Los datos que pide el facturador del SRI. Aquí no se emite: se copian. */
export function InvoiceForm({
  client,
  order,
  onDone,
}: {
  client: ApiClient;
  order: Order;
  onDone: () => Promise<void>;
}) {
  const [f, setF] = useState<Invoice>(order.invoice ?? { id_number: "", name: "", email: "" });
  const { busy, error, run } = useAction();
  const save = (invoice: Invoice | null) =>
    void run(async () => {
      await client.put("/api/orders/{id}/invoice", { invoice }, { params: { id: order.order_id } });
      toast(invoice ? "Datos de factura guardados" : "Queda como consumidor final");
      await onDone();
    });
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save(f);
      }}
    >
      <TextField
        label="Cédula o RUC"
        inputMode="numeric"
        required
        pattern="[0-9]{10}|[0-9]{13}"
        title="10 números de la cédula o 13 del RUC"
        maxLength={13}
        value={f.id_number}
        onChange={(e) => setF({ ...f, id_number: e.target.value.replace(/\D/g, "") })}
      />
      <TextField
        label="Nombre o razón social"
        required
        maxLength={120}
        value={f.name}
        onChange={(e) => setF({ ...f, name: e.target.value })}
      />
      <TextField
        label="Correo"
        type="email"
        required
        maxLength={160}
        value={f.email}
        onChange={(e) => setF({ ...f, email: e.target.value })}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={busy}>
          Guardar
        </Button>
        {order.invoice && (
          <Button variant="ghost" disabled={busy} onClick={() => save(null)}>
            Consumidor final
          </Button>
        )}
      </div>
    </form>
  );
}

/** Los datos ya guardados, listos para pegarlos en el facturador. */
export function InvoiceData({ invoice: i }: { invoice: Invoice }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${i.id_number}\n${i.name}\n${i.email}`);
      toast("Datos copiados");
    } catch {
      toast("Tu navegador no dejó copiar", "info");
    }
  };
  return (
    <div className="flex items-start gap-3 rounded-control bg-ink/5 px-3 py-2">
      <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <strong>Factura</strong> a {i.name}
        <span className="block text-sm text-muted">
          {i.id_number}, {i.email}
        </span>
      </p>
      <Button
        safe
        variant="ghost"
        size="sm"
        className="shrink-0 px-3"
        aria-label="Copiar los datos de la factura"
        onClick={() => void copy()}
      >
        <Copy aria-hidden="true" className="size-5" />
      </Button>
    </div>
  );
}
