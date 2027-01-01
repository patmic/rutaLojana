import type { ApiClient, Order } from "@localidad/api-sdk";

/**
 * Desocupa una mesa: lo que ya pagaron deja de ocuparla, y quien estaba sentado se da por ido.
 * Devuelve cómo deshacerlo.
 */
export async function leaveTable(
  client: ApiClient,
  t: { orders: Order[]; seated?: { reservation_id: string } },
) {
  const order_ids = t.orders.filter((o) => o.still_seated).map((o) => o.order_id);
  const mark = async (left: boolean) => {
    if (order_ids.length) await client.post("/api/orders/left", { order_ids, left });
    if (t.seated)
      await client.put(
        "/api/reservations/{id}/status",
        { status: left ? "completed" : "seated" },
        { params: { id: t.seated.reservation_id } },
      );
  };
  await mark(true);
  return () => mark(false);
}
