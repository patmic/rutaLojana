import {
  money,
  type NetworkOrder,
  type NetworkReservation,
  type SiteSummary,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  buttonClass,
  Empty,
  LoadError,
  Skeleton,
  useAsync,
} from "@localidad/design-system";
import {
  isFulfilled,
  isUpcoming,
  longDate,
  orderProgress,
  people,
  placesOf,
  reservationStatus,
  time,
  type Account,
  type Draft,
} from "@localidad/site-kit";
import { ChevronRight, QrCode } from "lucide-react";
import { useEffect, useMemo, type ReactNode } from "react";
import { Page } from "./Page";
import { Cover } from "./SiteCard";
import { openHref, prepareOpening } from "./open";

const REFRESH_MS = 20_000;

const texts = {
  pedidos: {
    title: "Tus pedidos",
    empty: "Aquí verás cómo van tus pedidos",
    reason: "Entra para ver tus pedidos.",
    none: "No tienes pedidos en camino",
  },
  reservas: {
    title: "Tus reservas",
    empty: "Aquí verás tus reservas",
    reason: "Entra para ver tus reservas.",
    none: "No tienes reservas próximas",
  },
};

/** Los pedidos o las reservas de la persona, en todos los negocios. */
export function Activity({
  kind,
  account,
  sites,
  drafts,
}: {
  kind: "pedidos" | "reservas";
  account: Account;
  sites: SiteSummary[];
  drafts: Draft[];
}) {
  const text = texts[kind];
  const site = (id: string) => sites.find((s) => s.tenant_id === id);
  // Está en este equipo: se ve aunque todavía no haya entrado a su cuenta.
  const pending = kind === "pedidos" && drafts.some((d) => site(d.tenant_id)) && (
    <section aria-labelledby="sin-enviar">
      <h2 id="sin-enviar" className="mb-3 text-xl font-bold">
        Sin enviar
      </h2>
      <ul className="grid gap-3">
        {drafts.map((d) => {
          const s = site(d.tenant_id);
          if (!s) return null;
          const place = s.locations.length > 0 && placesOf(s).find((p) => p.id === d.place)?.name;
          return (
            <Row
              key={d.tenant_id}
              site={s}
              view="pedido"
              badge={<Badge tone="warn">Borrador</Badge>}
            >
              {d.items === 1 ? "1 producto" : `${d.items} productos`}, {money(d.total, d.currency)}
              {place && <span className="block">{place}</span>}
              <span className="block font-semibold text-primary">Continuar con el pedido</span>
            </Row>
          );
        })}
      </ul>
    </section>
  );
  const customer = account.customer;
  const client = useMemo(() => account.networkClient(), [account]);
  const data = useAsync(async () => {
    if (!customer) return null;
    const [orders, reservations, ratings] = await Promise.all([
      client.get("/api/me/orders"),
      client.get("/api/me/reservations"),
      // Sin este dato la lista sale igual, sin invitar a calificar.
      client.get("/api/me/ratings").catch(() => undefined),
    ]);
    return { orders, reservations, ratings };
  }, [client, customer?.access_token]);
  const active = kind === "pedidos" && data.data?.orders.some((o) => orderProgress(o).active);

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
      <Page title={text.title}>
        {pending}
        <Empty title={text.empty}>
          <p className="mb-5">De todos los negocios, en un solo lugar.</p>
          <Button onClick={() => void account.requireCustomer(text.reason)}>Entrar</Button>
        </Empty>
      </Page>
    );
  if (data.error && !data.data)
    return (
      <Page title={text.title}>
        {pending}
        <LoadError error={data.error} retry={data.reload} />
      </Page>
    );
  if (!data.data)
    return (
      <Page title={text.title}>
        {pending}
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </Page>
    );

  const { orders, reservations, ratings } = data.data;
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
        {o.location_name && <span className="block">{o.location_name}</span>}
        {p.active && o.scheduled_for && (
          <span className="block">
            Para tu reserva del {longDate(o.scheduled_for)}, {time(o.scheduled_for)}
          </span>
        )}
        {p.active && p.help && <span className="block">{p.help}</span>}
        {o.cancel_reason && <span className="block">Motivo: {o.cancel_reason}</span>}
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
          {r.location_name && `, ${r.location_name}`}
        </span>
        {isFulfilled(r) && ratings && !ratings.some((x) => x.tenant_id === r.tenant_id) && (
          <span className="block font-semibold text-primary">Califica tu visita</span>
        )}
      </Row>
    );
  };

  const [now, before] =
    kind === "pedidos"
      ? [
          orders.filter((o) => orderProgress(o).active).map(order),
          orders
            .filter((o) => !orderProgress(o).active)
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .map(order),
        ]
      : [
          reservations
            .filter((r) => isUpcoming(r) || (r.status === "seated" && !isFulfilled(r)))
            .sort((a, b) => a.reserved_for.localeCompare(b.reserved_for))
            .map(reservation),
          reservations
            .filter((r) => !isUpcoming(r) && (r.status !== "seated" || isFulfilled(r)))
            .sort((a, b) => b.reserved_for.localeCompare(a.reserved_for))
            .map(reservation),
        ];

  return (
    <Page title={text.title}>
      {pending}
      {now.length > 0 ? (
        <>
          <ul className="grid gap-3">{now}</ul>
          {kind === "reservas" && (
            <a href="#/qr" className={buttonClass("secondary")}>
              <QrCode aria-hidden="true" className="size-5" /> Al llegar, muestra tu QR
            </a>
          )}
        </>
      ) : (
        !pending && (
          <Empty title={text.none}>
            <a
              href={kind === "reservas" ? "#/mapa/reservas" : "#/mapa"}
              className="font-semibold text-ink underline"
            >
              Ver los negocios
            </a>
          </Empty>
        )
      )}
      {before.length > 0 && (
        <section aria-labelledby="antes">
          <h2 id="antes" className="mb-3 mt-6 text-xl font-bold">
            Antes
          </h2>
          <ul className="grid gap-3">{before.slice(0, 30)}</ul>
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
        onClick={() => prepareOpening(site)}
        className={`${box} transition-transform duration-150 ease-ui active:scale-[0.985]`}
      >
        {body}
        <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-muted" />
      </a>
    </li>
  );
}
