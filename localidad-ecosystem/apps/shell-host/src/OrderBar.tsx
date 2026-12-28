import { money } from "@localidad/api-sdk";
import { useAsync } from "@localidad/design-system";
import { orderProgress, useClient, useLive, type SiteSession } from "@localidad/site-kit";
import type { ReactNode } from "react";

/** El pedido que se arma o, si ya se envió, cómo va. Vive en la barra de abajo. */
export function OrderTab({ session, current }: { session: SiteSession; current: boolean }) {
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
      <Tab href={session.appUrl("pedido") ?? "#pedido"} current={current}>
        {/* Cada plato que entra se nota en el número. */}
        <span
          key={items}
          className="grid size-7 shrink-0 place-items-center rounded-full bg-on-primary text-sm font-bold tabular-nums text-primary transition-[scale] duration-300 ease-ui starting:scale-150 motion-reduce:transition-none"
        >
          {items}
        </span>
        <span className="leading-tight">
          <span className="block text-sm font-semibold">Mi pedido</span>
          <span className="block font-bold tabular-nums">{money(total, cart[0]?.currency)}</span>
        </span>
      </Tab>
    );
  if (active)
    return (
      <Tab href="#pedido" current={current}>
        <span aria-live="polite" className="leading-tight">
          <span className="block text-sm font-semibold">Pedido {active.o.order_number}</span>
          <span className="block font-bold">{active.p.title}</span>
        </span>
      </Tab>
    );
  return null;
}

function Tab({ href, current, children }: { href: string; current: boolean; children: ReactNode }) {
  return (
    <a
      href={href}
      aria-current={current ? "page" : undefined}
      className="my-1.5 mr-2.5 flex min-h-13 shrink-0 items-center gap-2.5 rounded-2xl bg-primary px-3.5 text-base text-on-primary transition-[translate,opacity,scale] duration-300 ease-ui active:scale-[0.97] motion-reduce:transition-none starting:translate-x-6 starting:opacity-0"
    >
      {children}
    </a>
  );
}
