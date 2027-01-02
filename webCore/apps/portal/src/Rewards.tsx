import type { NetworkCard, NetworkCoupon, SiteSummary } from "@localidad/api-sdk";
import {
  Button,
  cx,
  Empty,
  LoadError,
  Skeleton,
  stampColumns,
  StampIcon,
  useAsync,
} from "@localidad/design-system";
import { inkOn } from "@localidad/map-kit";
import type { Account } from "@localidad/site-kit";
import { TicketPercent } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { Page } from "./Page";
import { openHref, prepareOpening } from "./open";
import { PaperEntry } from "./PaperCoupon";

export function Rewards({ account, sites }: { account: Account; sites: SiteSummary[] }) {
  const customer = account.customer;
  const client = useMemo(() => account.networkClient(), [account]);
  const cards = useAsync(
    () => (customer ? client.get("/api/me/loyalty") : Promise.resolve(null)),
    [client, customer?.access_token],
  );
  const coupons = useAsync(
    () =>
      customer
        ? client.get("/api/me/coupons").catch((): NetworkCoupon[] => [])
        : Promise.resolve([]),
    [client, customer?.access_token],
  );
  const withRewards = sites.filter((s) => s.modules.includes("loyalty"));

  if (!customer)
    return (
      <Page title="Tus premios">
        <Empty title="Junta estrellas y gana en cada negocio">
          <p className="mb-5">Con la misma cuenta, sin tarjetas de cartón.</p>
          <Button onClick={() => void account.requireCustomer("Entra para juntar estrellas.")}>
            Entrar con mi correo
          </Button>
        </Empty>
        <Places sites={withRewards} />
      </Page>
    );
  if (cards.error && !cards.data)
    return (
      <Page title="Tus premios">
        <LoadError error={cards.error} retry={cards.reload} />
      </Page>
    );
  if (!cards.data)
    return (
      <Page title="Tus premios">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </Page>
    );
  const mine = cards.data.flatMap((card) => {
    const site = sites.find((s) => s.tenant_id === card.tenant_id);
    return site ? [{ card, site }] : [];
  });
  return (
    <Page title="Tus premios">
      <Coupons list={coupons.data ?? []} sites={sites} />
      <Paper />
      {mine.length === 0 && (
        <Empty title="Todavía no tienes estrellas">
          Muestra tu código en la caja o haz un pedido.
        </Empty>
      )}
      <ul className="grid gap-4">
        {mine.map(({ card, site }) => (
          <li key={site.tenant_id}>
            <StampCard card={card} site={site} />
          </li>
        ))}
      </ul>
      <Places sites={withRewards.filter((s) => !mine.some((m) => m.site === s))} />
    </Page>
  );
}

function StampCard({ card, site }: { card: NetworkCard; site: SiteSummary }) {
  const goal = card.goal ?? 0;
  const ready = goal > 0 && card.balance >= goal;
  const missing = goal - card.balance;
  return (
    <a
      href={openHref(site, "premios")}
      onClick={() => prepareOpening(site)}
      className="grid gap-5 rounded-card p-5 transition-transform duration-150 ease-ui active:scale-[0.985]"
      style={
        {
          background: site.color,
          color: inkOn(site.color),
          "--stamp-detail": site.color,
        } as CSSProperties
      }
    >
      <span className="flex items-baseline justify-between gap-4">
        <strong className="font-heading text-2xl leading-none">{site.display_name}</strong>
        <span className="whitespace-nowrap text-lg font-bold tabular-nums">
          {card.balance}
          {goal > 0 && ` de ${goal}`}
        </span>
      </span>
      {goal > 0 && goal <= 20 && (
        <span
          aria-hidden="true"
          className="grid justify-start gap-x-4 gap-y-3"
          style={{ gridTemplateColumns: `repeat(${stampColumns(goal)}, 2.75rem)` }}
        >
          {Array.from({ length: goal }, (_, i) => (
            <StampIcon
              key={i}
              icon={card.icon}
              className={cx("size-11", i >= card.balance && "opacity-25")}
            />
          ))}
        </span>
      )}
      <span className="text-lg">
        {card.next_reward
          ? ready
            ? `Ya puedes canjear: ${card.next_reward}`
            : `${missing === 1 ? "Te falta 1 estrella" : `Te faltan ${missing} estrellas`} para ${card.next_reward}`
          : "Sigue juntando estrellas"}
      </span>
    </a>
  );
}

const until = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long" });

/** Los que reclamó o le dieron, sin usar. Se descuentan al mostrar el QR de siempre. */
function Coupons({ list, sites }: { list: NetworkCoupon[]; sites: SiteSummary[] }) {
  const shown = list.flatMap((c) => {
    const site = sites.find((s) => s.tenant_id === c.tenant_id);
    return site ? [{ c, site }] : [];
  });
  if (shown.length === 0) return null;
  return (
    <section aria-labelledby="cupones" className="mb-2">
      <h2 id="cupones" className="text-xl font-bold">
        Tus cupones
      </h2>
      <p className="mb-3 text-muted">Muestra tu QR al pagar y te los descuentan.</p>
      <ul className="grid gap-3">
        {shown.map(({ c, site }) => (
          <li key={c.coupon_id}>
            <a
              href={openHref(site, "carta")}
              onClick={() => prepareOpening(site)}
              className="grid gap-0.5 rounded-card border-2 border-dashed border-ink/40 bg-surface px-4 py-3"
            >
              <strong className="text-lg leading-tight">{c.title}</strong>
              <span className="text-muted">
                {site.display_name}, {c.code}, hasta el {until.format(new Date(c.expires_at))}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Un cupón de la calle se abre con la cámara; esto es para cuando no se deja leer. */
function Paper() {
  const [open, setOpen] = useState(false);
  return open ? (
    <PaperEntry />
  ) : (
    <Button variant="secondary" className="justify-self-start" onClick={() => setOpen(true)}>
      <TicketPercent aria-hidden="true" className="size-5" /> Tengo un cupón impreso
    </Button>
  );
}

function Places({ sites }: { sites: SiteSummary[] }) {
  if (sites.length === 0) return null;
  return (
    <section aria-labelledby="donde">
      <h2 id="donde" className="mb-3 mt-6 text-xl font-bold">
        También dan premios
      </h2>
      <ul className="flex flex-wrap gap-2">
        {sites.map((s) => (
          <li key={s.tenant_id}>
            <a
              href={openHref(s, "premios")}
              onClick={() => prepareOpening(s)}
              className="flex min-h-12 items-center gap-2.5 rounded-full border border-line bg-surface px-4 font-semibold"
            >
              <span
                aria-hidden="true"
                className="size-3 rounded-full"
                style={{ background: s.color }}
              />
              {s.display_name}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
