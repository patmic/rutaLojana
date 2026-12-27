import { money } from "@localidad/api-sdk";
import { useAsync } from "@localidad/design-system";
import { orderProgress, useClient, useLive, type SiteSession } from "@localidad/site-kit";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/** Una sola barra: el pedido que se arma o, si ya se envió, cómo va. */
export function OrderBar({ session }: { session: SiteSession }) {
  const { customer, items, total, cart } = session;
  const client = useClient(session, "shell-host");
  const orders = useAsync(
    () => (customer ? client.get("/api/orders/mine") : Promise.resolve([])),
    [client, customer?.access_token],
  );
  useLive(client, "/api/orders/stream", () => void orders.reload(), !!customer);
  const active = orders.data?.map((o) => ({ o, p: orderProgress(o) })).find(({ p }) => p.active);

  if (items > 0)
    return (
      <Bar href={session.appUrl("pedido") ?? "#pedido"}>
        <span className="grid size-9 place-items-center rounded-full bg-on-primary font-bold tabular-nums text-primary">
          {items}
        </span>
        <span className="flex-1">Ver mi pedido</span>
        <span className="tabular-nums">{money(total, cart[0]?.currency)}</span>
      </Bar>
    );
  if (active)
    return (
      <Bar href="#pedido">
        <span aria-live="polite" className="flex-1">
          Pedido {active.o.order_number}: {active.p.title.toLowerCase()}
        </span>
        <span>Ver</span>
      </Bar>
    );
  return null;
}

function Bar({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="mx-3 mb-3 flex min-h-16 items-center gap-3 rounded-card bg-primary px-4 text-lg font-bold text-on-primary shadow-float transition-[transform,opacity] duration-300 ease-ui active:scale-[0.98] starting:translate-y-4 starting:opacity-0"
    >
      {children}
      <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
    </a>
  );
}
