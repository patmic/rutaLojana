import { Button, Confirm, Empty, LoadError, toast, useAsync } from "@localidad/design-system";
import { MotionProvider } from "@localidad/motion-kit";
import {
  ORDERS_EVENT,
  orderProgress,
  pendingSend,
  useClient,
  useLive,
  useSession,
  type MfeProps,
  type SiteSession,
} from "@localidad/site-kit";
import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
  // Pagar no es irse: puede pedir un postre. La mesa se olvida cuando el equipo la desocupa.
  const there = seated ?? orders.data?.find((o) => o.still_seated);
  const wasSeated = useRef<string>(undefined);
  useEffect(() => {
    if (!orders.data) return;
    const left = wasSeated.current;
    wasSeated.current = there?.table_label ?? undefined;
    if (left && !there && cart.length === 0 && session.table === left) session.chooseTable(null);
  }, [orders.data, there, cart.length, session]);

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
        {cart.length > 0 && (
          <Draft
            session={session}
            onEmpty={() => {
              // Sin nada pedido en esa mesa, tampoco tiene por qué seguir recordándola.
              if (!there) session.chooseTable(null);
            }}
          >
            <Cart session={session} client={client} onSent={refresh} />
          </Draft>
        )}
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

/**
 * Lo que se está armando y todavía no se envía. En computadora va al lado de la carta, en una
 * hoja como las de los pedidos enviados: lo separa del fondo sin pelear con los platos.
 */
function Draft({
  session,
  onEmpty,
  children,
}: {
  session: SiteSession;
  onEmpty: () => void;
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  const count = session.items === 1 ? "1 producto" : `${session.items} productos`;
  return (
    <section
      aria-label="Pedido sin enviar"
      className="lg:rounded-card lg:border lg:border-line lg:bg-surface lg:p-5 lg:shadow-float"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="leading-tight">
          <strong className="block text-xl">Sin enviar</strong>
          <span className="text-muted">{count}</span>
        </p>
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="press -mr-2 flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold text-muted hover:bg-ink/5 hover:text-ink"
        >
          <Trash2 aria-hidden="true" className="size-5" /> Vaciar
        </button>
      </div>
      {/* Adentro, lo que se toca resalta sobre la hoja y no al revés. */}
      <div className="lg:[--rl-surface:var(--rl-background)]">{children}</div>
      <Confirm
        open={asking}
        title="¿Vaciar tu pedido?"
        no="Conservarlo"
        yes="Sí, vaciarlo"
        onNo={() => setAsking(false)}
        onYes={() => {
          setAsking(false);
          session.clearCart();
          onEmpty();
          toast("Tu pedido quedó vacío");
        }}
      >
        Se quita {count} que todavía no envías. Lo que ya pediste sigue igual.
      </Confirm>
    </section>
  );
}
