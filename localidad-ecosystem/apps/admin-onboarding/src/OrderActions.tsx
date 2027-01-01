import { money, type ApiClient, type Order } from "@localidad/api-sdk";
import { Button, cx, Notice, Stepper, TextField, toast, useAction } from "@localidad/design-system";
import { useState } from "react";

const whyCancel = [
  "Se fue sin esperar",
  "Se fue sin pagar",
  "Se acabó un plato",
  "Pedido repetido",
  "Error al anotarlo",
  "Demora",
];

/** Cancelar pide el motivo: es lo primero que pregunta quien no estuvo. Vale para una mesa entera. */
export function CancelOrder({
  client,
  orders,
  onDone,
}: {
  client: ApiClient;
  orders: Order[];
  onDone: () => Promise<void>;
}) {
  const one = orders.length === 1 ? orders[0]! : undefined;
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          // Si uno falla, los que ya se cancelaron salen de la lista y se repite con el resto.
          for (const o of orders)
            await client.put(
              "/api/orders/{id}/status",
              { status: "cancelled", cancel_reason: reason.trim() },
              { params: { id: o.order_id } },
            );
          toast(
            one ? `Pedido ${one.order_number} cancelado` : `${orders.length} pedidos cancelados`,
            "info",
          );
          await onDone();
        });
      }}
    >
      <p>
        {orders.some((o) => o.from_app)
          ? "El cliente verá en su celular que se canceló y por qué."
          : "Sale de la cocina y queda en la bitácora."}
      </p>
      <div role="group" aria-label="Motivos frecuentes" className="flex flex-wrap gap-2">
        {whyCancel.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reason === r}
            onClick={() => setReason(r)}
            className={cx(
              "min-h-11 rounded-full border px-4 font-semibold transition-transform duration-150 ease-ui active:scale-95",
              reason === r ? "border-primary bg-primary text-on-primary" : "border-line bg-surface",
            )}
          >
            {r}
          </button>
        ))}
      </div>
      <TextField
        label="Motivo"
        required
        maxLength={200}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" variant="danger" busy={busy} disabled={!reason.trim()}>
        {one ? `Cancelar pedido ${one.order_number}` : `Cancelar los ${orders.length} pedidos`}
      </Button>
    </form>
  );
}

/** Quitar platos de un pedido ya enviado. Agregar es tomar otro en la misma mesa. */
export function EditOrder({
  client,
  order,
  onDone,
}: {
  client: ApiClient;
  order: Order;
  onDone: () => Promise<void>;
}) {
  const [left, setLeft] = useState<Record<number, number>>({});
  const { busy, error, run } = useAction();
  const changes = order.items
    .map((i) => ({ item_id: i.item_id, quantity: left[i.item_id] ?? i.quantity, was: i.quantity }))
    .filter((i) => i.quantity !== i.was);
  const empty = order.items.every((i) => (left[i.item_id] ?? i.quantity) === 0);
  return (
    <div className="grid gap-4">
      <p className="text-muted">Baja la cantidad de lo que no va. La cuenta se corrige sola.</p>
      <ul className="divide-y divide-line">
        {order.items.map((i) => {
          const n = left[i.item_id] ?? i.quantity;
          return (
            <li key={i.item_id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span
                  className={cx("block font-semibold leading-tight", n === 0 && "line-through")}
                >
                  {i.name}
                </span>
                <span className="block text-sm text-muted">
                  {[...i.options.map((o) => o.choice), money(i.unit_price, order.currency)].join(
                    ", ",
                  )}
                </span>
              </span>
              <Stepper
                label={`Cantidad de ${i.name}`}
                value={n}
                min={0}
                max={i.quantity}
                onChange={(q) => setLeft({ ...left, [i.item_id]: q })}
              />
            </li>
          );
        })}
      </ul>
      {order.coupon_applied && changes.length > 0 && (
        <Notice tone="warn">
          El cupón {order.coupon} se quita, porque la cuenta cambia. Vuelve a aplicarlo al cobrar.
        </Notice>
      )}
      {empty && <Notice tone="warn">No queda nada en el pedido. Mejor cancélalo.</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button
        busy={busy}
        disabled={changes.length === 0 || empty}
        onClick={() =>
          void run(async () => {
            await client.put(
              "/api/orders/{id}/items",
              { items: changes.map(({ item_id, quantity }) => ({ item_id, quantity })) },
              { params: { id: order.order_id } },
            );
            toast(`Pedido ${order.order_number} corregido`);
            await onDone();
          })
        }
      >
        Guardar cambios
      </Button>
    </div>
  );
}
