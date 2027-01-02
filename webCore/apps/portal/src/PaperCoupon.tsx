import type { ApiClient, CouponCard, NetworkCoupon, SiteSummary } from "@localidad/api-sdk";
import {
  Button,
  buttonClass,
  LoadError,
  Notice,
  Skeleton,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { cardText, read, readCard, write, type Account } from "@localidad/site-kit";
import { QrCode } from "lucide-react";
import { useMemo, useState } from "react";
import { openHref, prepareOpening } from "./open";
import { Page } from "./Page";

const PENDING = "rl:cupon-impreso";
/** Quien crea su cuenta sale al correo a aceptarla: al volver, sigue en su cupón. */
export const pendingPaper = () => read<string>(PENDING);

const until = new Intl.DateTimeFormat("es-EC", {
  timeZone: "America/Guayaquil",
  day: "numeric",
  month: "long",
});

const closed: Record<Exclude<CouponCard["state"], "free">, string> = {
  claimed: "Este cupón ya está guardado en una cuenta.",
  cancelled: "Este cupón ya no vale.",
  expired: "Este cupón ya venció.",
};

/** Lo que se abre al escanear un cupón impreso: qué trae, y guardarlo en la cuenta. */
export function PaperCoupon({
  account,
  api,
  code,
  sites,
}: {
  account: Account;
  api: ApiClient;
  code: string;
  sites: SiteSummary[] | undefined;
}) {
  const client = useMemo(() => account.networkClient(), [account]);
  const card = useAsync(
    () => api.get("/api/public/cards/{code}", { params: { code } }),
    [api, code],
  );
  const [mine, setMine] = useState<NetworkCoupon[]>();
  const { busy, error, run } = useAction();
  const claim = async () => {
    write(PENDING, code);
    if (!(await account.requireCustomer("Entra o crea tu cuenta para guardar tu cupón."))) return;
    void run(async () => {
      try {
        setMine(
          await account
            .networkClient()
            .post("/api/me/cards/{code}", undefined, { params: { code } }),
        );
        toast("Ya es tuyo");
      } finally {
        write(PENDING, null);
      }
    });
  };
  // Ya lo había guardado, y volvió a escanear el papel: se le muestra otra vez, sin asustar.
  const again = useAsync(
    () =>
      account.customer && card.data?.state === "claimed"
        ? client
            .post("/api/me/cards/{code}", undefined, { params: { code } })
            .catch((): NetworkCoupon[] => [])
        : Promise.resolve([]),
    [client, account.customer?.access_token, card.data],
  );

  if (card.error && !card.data)
    return (
      <Page title="Tu cupón">
        {(card.error as { status?: number }).status === 404 ? (
          <>
            <Notice tone="warn">{card.error.message}</Notice>
            <PaperEntry />
          </>
        ) : (
          <LoadError error={card.error} retry={card.reload} />
        )}
      </Page>
    );
  if (!card.data || !sites)
    return (
      <Page title="Tu cupón">
        <Skeleton className="h-60" />
      </Page>
    );
  const c = card.data;
  const site = (id: string) => sites.find((s) => s.tenant_id === id);
  const saved = mine ?? (again.data?.length ? again.data : undefined);
  const offers = saved
    ? saved.map((x) => ({
        key: x.coupon_id,
        tenant_id: x.tenant_id,
        title: x.title,
        used: x.state === "used",
      }))
    : c.offers.map((o) => ({
        key: o.offer_id,
        tenant_id: o.tenant_id,
        title: o.title,
        used: o.used,
      }));
  return (
    <Page
      title={
        saved
          ? "Ya es tuyo"
          : offers.length === 1
            ? "Tienes un cupón"
            : `Tienes ${offers.length} cupones`
      }
    >
      <p className="text-lg">
        {c.title}. Hasta el {until.format(new Date(c.ends_at))}.
      </p>
      <ul className="grid gap-3">
        {offers.map((o) => {
          const s = site(o.tenant_id);
          const body = (
            <>
              <strong className="font-heading text-2xl leading-tight">{o.title}</strong>
              <span className="text-muted">
                {s?.display_name ?? "Negocio de la ruta"}
                {o.used && ". Ya se usó"}
              </span>
            </>
          );
          const box =
            "grid gap-1 rounded-card border-2 border-dashed border-ink/40 bg-surface px-5 py-4";
          return (
            <li key={o.key}>
              {saved && s ? (
                <a className={box} href={openHref(s, "carta")} onClick={() => prepareOpening(s)}>
                  {body}
                </a>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {error && <Notice tone="bad">{error}</Notice>}
      {saved ? (
        <>
          <p className="text-lg">
            Al pagar muestra tu QR y te lo descuentan. Toca un cupón para ver la carta de ese
            negocio.
          </p>
          <a href="#/qr" className={buttonClass("primary", "md", "min-h-14 text-lg")}>
            <QrCode aria-hidden="true" className="size-6" /> Ver mi QR
          </a>
          <a href="#/premios" className={buttonClass("secondary")}>
            Todos mis cupones
          </a>
        </>
      ) : c.state === "free" ? (
        <Button className="min-h-14 text-lg" busy={busy} onClick={() => void claim()}>
          Guardar en mi cuenta
        </Button>
      ) : again.loading ? (
        <Skeleton className="h-14" />
      ) : (
        <Notice tone="warn">
          {closed[c.state]}{" "}
          {c.state === "claimed" && !account.customer && (
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => void account.requireCustomer("Entra para ver tu cupón.")}
            >
              Si es tuyo, entra
            </button>
          )}
        </Notice>
      )}
      {!saved && <p className="text-muted">Código {cardText(c.code)}</p>}
    </Page>
  );
}

/** Para quien no puede escanearlo: el código que está debajo del QR. */
export function PaperEntry() {
  const [text, setText] = useState("");
  const code = readCard(text);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (code) location.hash = `#/cupon/${code}`;
      }}
    >
      <TextField
        label="Código del cupón"
        hint="Diez letras y números, debajo del QR."
        autoCapitalize="characters"
        autoComplete="off"
        maxLength={12}
        value={text}
        onChange={(e) => setText(e.target.value.toUpperCase())}
      />
      <Button type="submit" variant="secondary" className="justify-self-start" disabled={!code}>
        Ver mi cupón
      </Button>
    </form>
  );
}
