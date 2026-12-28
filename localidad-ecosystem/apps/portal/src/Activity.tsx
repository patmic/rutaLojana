import {
  money,
  type NetworkOrder,
  type NetworkReservation,
  type SiteSummary,
} from "@localidad/api-sdk";
import { Badge, Button, Empty, LoadError, Skeleton, useAsync } from "@localidad/design-system";
import {
  isUpcoming,
  longDate,
  orderProgress,
  people,
  reservationStatus,
  time,
  type Account,
} from "@localidad/site-kit";
import { ChevronRight } from "lucide-react";
import { useEffect, useMemo, type ReactNode } from "react";
import { Page } from "./Page";
import { Cover } from "./SiteCard";
import { openHref, prepareOpening } from "./open";

const REFRESH_MS = 20_000;

export function Activity({ account, sites }: { account: Account; sites: SiteSummary[] }) {
  const customer = account.customer;
  const client = useMemo(() => account.networkClient(), [account]);
  const data = useAsync(async () => {
    if (!customer) return null;
    const [orders, reservations] = await Promise.all([
      client.get("/api/me/orders"),
      client.get("/api/me/reservations"),
    ]);
    return { orders, reservations };
  }, [client, customer?.access_token]);
  const active = data.data?.orders.some((o) => orderProgress(o).active);

  // Los pedidos son de varios negocios: se consulta mientras algo esté en camino.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void data.reload();
    };
    addEventListener("visibilitychange", refresh);
    const timer = active ? setInterval(refresh, REFRESH_MS) : undefined;
    return () => {
      removeEventListener("visibilitychange", refresh);
      clearInterval(timer);
    };
  }, [active, data.reload]);

  if (!customer)
    return (
      <Page title="Tus pedidos y reservas">
        <Empty title="Aquí verás cómo van tus pedidos y reservas">
          <p className="mb-5">De todos los negocios, en un solo lugar.</p>
          <Button
            onClick={() => void account.requireCustomer("Entra para ver tus pedidos y reservas.")}
          >
            Entrar con mi correo
          </Button>
        </Empty>
      </Page>
    );
  if (data.error && !data.data)
    return (
      <Page title="Tus pedidos y reservas">
        <LoadError error={data.error} retry={data.reload} />
      </Page>
    );
  if (!data.data)
    return (
      <Page title="Tus pedidos y reservas">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </Page>
    );

  const { orders, reservations } = data.data;
  const now = {
    orders: orders.filter((o) => orderProgress(o).active),
    reservations: reservations.filter(isUpcoming),
  };
  const before = [
    ...orders.filter((o) => !orderProgress(o).active).map((o) => ({ at: o.created_at, o })),
    ...reservations.filter((r) => !isUpcoming(r)).map((r) => ({ at: r.reserved_for, r })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const site = (id: string) => sites.find((s) => s.tenant_id === id);

  const order = (o: NetworkOrder) => {
    const p = orderProgress(o);
    return (
      <Row
        key={o.order_id}
        site={site(o.tenant_id)}
        view="pedido"
        badge={<Badge tone={p.tone}>{p.title}</Badge>}
      >
        Pedido {o.order_number}, {money(o.total, o.currency)}
        {p.active && p.help && <span className="block">{p.help}</span>}
        {!p.active && o.status === "paid" && !o.rated && (
          <span className="block font-semibold text-primary">Califica tu pedido</span>
        )}
      </Row>
    );
  };
  const reservation = (r: NetworkReservation) => {
    const [text, tone] = reservationStatus[r.status];
    return (
      <Row
        key={r.reservation_id}
        site={site(r.tenant_id)}
        view="reservar"
        badge={<Badge tone={tone}>{text}</Badge>}
      >
        <span className="inline-block first-letter:uppercase">{longDate(r.reserved_for)}</span>,{" "}
        {time(r.reserved_for)}
        <span className="block">
          {people(r.party_size)}
          {r.table_label && `, ${r.table_label}`}
        </span>
      </Row>
    );
  };

  return (
    <Page title="Tus pedidos y reservas">
      {now.orders.length + now.reservations.length === 0 ? (
        <Empty title="No tienes nada en camino">
          <a href="#/mapa" className="font-semibold text-ink underline">
            Ver los negocios
          </a>
        </Empty>
      ) : (
        <ul className="grid gap-3">
          {now.orders.map(order)}
          {now.reservations.map(reservation)}
        </ul>
      )}
      {before.length > 0 && (
        <section aria-labelledby="antes">
          <h2 id="antes" className="mb-3 mt-6 text-xl font-bold">
            Antes
          </h2>
          <ul className="grid gap-3">
            {before.slice(0, 30).map((x) => ("o" in x ? order(x.o) : reservation(x.r)))}
          </ul>
        </section>
      )}
    </Page>
  );
}

function Row({
  site,
  view,
  badge,
  children,
}: {
  site?: SiteSummary;
  view: string;
  badge: ReactNode;
  children: ReactNode;
}) {
  const body = (
    <>
      {site && <Cover site={site} className="size-16 shrink-0 rounded-control" />}
      <span className="min-w-0 flex-1">
        <span className="mb-1 flex flex-wrap items-center gap-2">
          <strong className="font-heading text-lg leading-tight">
            {site?.display_name ?? "Negocio"}
          </strong>
          {badge}
        </span>
        <span className="block text-muted">{children}</span>
      </span>
    </>
  );
  const box = "flex items-center gap-4 rounded-card border border-line bg-surface p-3";
  // Un negocio suspendido ya no está en la lista: su historial se ve sin enlace.
  if (!site) return <li className={box}>{body}</li>;
  return (
    <li>
      <a
        href={openHref(site, view)}
        onClick={(e) => prepareOpening(site, e.currentTarget)}
        className={`${box} transition-transform duration-150 ease-ui active:scale-[0.985]`}
      >
        {body}
        <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-muted" />
      </a>
    </li>
  );
}
