import { Button, Empty, LoadError, toast, useAsync } from "@localidad/design-system";
import { MotionProvider } from "@localidad/motion-kit";
import {
  ORDERS_EVENT,
  orderProgress,
  pendingSend,
  useClient,
  useLive,
  useSession,
  type MfeProps,
} from "@localidad/site-kit";
import { useEffect, useState } from "react";
import { Cart } from "./Cart";
import { OrderCard } from "./OrderCard";
import { SharedTable, useSharedTable } from "./SharedTable";
import { Rate } from "./Rate";
import "./styles.css";

export default function App({ session }: MfeProps) {
  const { customer, buyer, buyerKey, cart } = useSession(session);
  const client = useClient(session, "mfe-orders");
  const orders = useAsync(
    () => (buyer ? client.get("/api/orders/mine") : Promise.resolve([])),
    [client, buyerKey],
    true,
  );
  const ratings = useAsync(
    () => (customer ? client.get("/api/orders/mine/ratings") : Promise.resolve([])),
    [client, customer?.access_token],
  );
  const refresh = async () => {
    await orders.reload();
    dispatchEvent(new Event(ORDERS_EVENT));
  };
  useLive(client, "/api/orders/stream", () => void refresh(), buyerKey.trim());
  const [showAll, setShowAll] = useState(false);
  // Al volver el internet, el pedido que se quedó sin respuesta aparece aquí si llegó.
  useEffect(() => {
    const lost = pendingSend.read(session.tenantId);
    const arrived = lost && orders.data?.find((o) => o.request_key === lost.key);
    if (!arrived) return;
    pendingSend.save(session.tenantId, null);
    // Lo que haya agregado después se queda, para enviarlo aparte.
    session.takeSent(arrived.items);
    toast(`Tu pedido ${arrived.order_number} sí llegó`);
  }, [orders.data, session]);

  const active = orders.data?.filter((o) => orderProgress(o).active) ?? [];
  // La mesa donde está sentado ahora: ahí ve también lo que pidieron los demás.
  const seated = active.find((o) => o.mode === "dine_in" && o.table_label && !o.scheduled_for);
  const table = useSharedTable(client, seated);
  const before = orders.data?.filter((o) => !orderProgress(o).active) ?? [];

  return (
    <MotionProvider motion={session.site.theme.motion}>
      <div className="grid grid-cols-1 gap-6">
        {active.map((o) => (
          <OrderCard
            key={o.order_id}
            order={o}
            client={client}
            table={o.table_label === seated?.table_label ? table : undefined}
            onChange={refresh}
          />
        ))}
        {seated && table && <SharedTable session={session} table={table} />}
        {cart.length > 0 && <Cart session={session} client={client} onSent={refresh} />}
        {cart.length === 0 && active.length === 0 && (
          <Empty title="Tu pedido está vacío">Elige algo de la carta y aparecerá aquí.</Empty>
        )}
        {buyer && orders.error && !orders.data && (
          <LoadError error={orders.error} retry={orders.reload} />
        )}
        {before.length > 0 && (
          <section aria-labelledby="antes">
            <h3 id="antes" className="mb-3 text-xl font-bold">
              Pedidos anteriores
            </h3>
            <div className="grid gap-3">
              {(showAll ? before : before.slice(0, 3)).map((o, i) => (
                <OrderCard key={o.order_id} order={o} client={client} onChange={orders.reload}>
                  {o.status === "paid" && ratings.data && (
                    <Rate
                      order={o}
                      first={i === 0}
                      session={session}
                      mine={ratings.data}
                      client={client}
                      onRated={ratings.reload}
                    />
                  )}
                </OrderCard>
              ))}
            </div>
            {!showAll && before.length > 3 && (
              <Button variant="ghost" className="mt-2" onClick={() => setShowAll(true)}>
                Ver todos ({before.length})
              </Button>
            )}
          </section>
        )}
      </div>
    </MotionProvider>
  );
}
