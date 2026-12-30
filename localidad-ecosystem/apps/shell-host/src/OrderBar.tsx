import { money } from "@localidad/api-sdk";
import { useAsync } from "@localidad/design-system";
import {
  ORDERS_EVENT,
  orderProgress,
  useClient,
  useLive,
  type SiteSession,
} from "@localidad/site-kit";
import { ChevronRight } from "lucide-react";
import { useEffect, type ReactNode } from "react";

/** El pedido que se arma o, si ya se envió, cómo va. Flota encima de la barra de abajo. */
export function OrderPill({
  session,
  live,
}: {
  session: SiteSession;
  /** Escucha por su cuenta. No hace falta si el pedido ya está montado: él avisa. */
  live: boolean;
}) {
  const { buyer, buyerKey, items, total, cart } = session;
  const client = useClient(session, "shell-host");
  const orders = useAsync(
    () => (buyer ? client.get("/api/orders/mine") : Promise.resolve([])),
    [client, buyerKey],
    true,
  );
  useLive(client, "/api/orders/stream", () => void orders.reload(), live && buyerKey.trim());
  useEffect(() => {
    const refresh = () => void orders.reload();
    addEventListener(ORDERS_EVENT, refresh);
    return () => removeEventListener(ORDERS_EVENT, refresh);
  }, [orders.reload]);
  const active = orders.data?.map((o) => ({ o, p: orderProgress(o) })).find(({ p }) => p.active);

  if (items > 0)
    return (
      <Pill href={session.appUrl("pedido") ?? "#pedido"}>
        {/* Cada plato que entra se nota en el número. */}
        <span
          key={items}
          className="grid h-8 min-w-8 shrink-0 place-items-center rounded-full bg-on-primary px-1.5 text-[0.95rem] font-bold tabular-nums text-primary transition-[scale] duration-300 ease-ui starting:scale-150 motion-reduce:transition-none"
        >
          {items}
        </span>
        <span className="font-semibold">Mi pedido</span>
        <span className="font-bold tabular-nums">{money(total, cart[0]?.currency)}</span>
      </Pill>
    );
  if (active)
    return (
      <Pill href="#pedido">
        <span aria-live="polite" className="pl-2">
          <span className="font-semibold">Pedido {active.o.order_number}:</span>{" "}
          <span className="font-bold">{active.p.title}</span>
        </span>
      </Pill>
    );
  return null;
}

/** Centrado: a la derecha taparía los botones de sumar de la carta. */
function Pill({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="order-pill press pointer-events-auto flex min-h-12 max-w-full items-center gap-2.5 whitespace-nowrap rounded-full bg-primary py-1.5 pl-2 pr-4 text-on-primary shadow-float outline-3 outline-background transition-[translate,opacity,scale] duration-400 ease-ui motion-reduce:transition-none starting:translate-y-6 starting:opacity-0"
    >
      {children}
      <ChevronRight aria-hidden="true" className="-mr-1 size-5 shrink-0" />
    </a>
  );
}
