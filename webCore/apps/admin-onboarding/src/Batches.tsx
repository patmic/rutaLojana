import type {
  ApiClient,
  CouponBatch,
  CouponBatchInput,
  CouponOfferInput,
  PrintedCard,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Card,
  Confirm,
  Empty,
  LoadError,
  Notice,
  SelectField,
  Sheet,
  Skeleton,
  TextField,
  toast,
  useAction,
  useAsync,
  useSheet,
} from "@localidad/design-system";
import { Plus, Printer, X } from "lucide-react";
import { useMemo, useState } from "react";
import { CouponPapers } from "./CouponPapers";
import { offerText } from "./Coupons";
import { useDishes } from "./dishes";
import { isoDay, longDay } from "./shared";

export interface Business {
  tenant_id: string;
  display_name: string;
}
interface Props {
  client: ApiClient;
  /** El negocio que imprime para sí mismo. Sin él, es la agencia con los de `businesses`. */
  business?: Business;
  businesses?: Business[];
  clientOf?: (tenant: string) => ApiClient;
}

const DAY = 86_400_000;
const MAX = 1000;

/** Las mismas acciones, en la dirección de la agencia o en la del negocio. */
function useBatches(client: ApiClient, agency: boolean) {
  return useMemo(
    () => ({
      list: () =>
        agency ? client.get("/api/coupon-batches") : client.get("/api/orders/coupons/batches"),
      create: (body: CouponBatchInput) =>
        agency
          ? client.post("/api/coupon-batches", body)
          : client.post("/api/orders/coupons/batches", body),
      cards: (id: string) =>
        agency
          ? client.get("/api/coupon-batches/{id}/cards", { params: { id } })
          : client.get("/api/orders/coupons/batches/{id}/cards", { params: { id } }),
      cancel: (id: string) =>
        agency
          ? client.post("/api/coupon-batches/{id}/cancel", undefined, { params: { id } })
          : client.post("/api/orders/coupons/batches/{id}/cancel", undefined, { params: { id } }),
    }),
    [client, agency],
  );
}

/** Tandas de cupones impresos: crearlas, imprimirlas y ver cuánta gente trajeron. */
export function Batches({ client, business, businesses = [], clientOf }: Props) {
  const agency = !business;
  const all = business ? [business] : businesses;
  const nameOf = (id: string) => all.find((b) => b.tenant_id === id)?.display_name ?? id;
  const api = useBatches(client, agency);
  const list = useAsync(api.list, [api]);
  const [adding, setAdding] = useState(false);
  const [printing, setPrinting] = useState<CouponBatch>();
  const [ending, setEnding] = useState<CouponBatch>();
  const { error, run } = useAction();
  const add = (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden="true" className="size-5" /> Tanda de cupones
    </Button>
  );
  return (
    <section aria-label="Cupones impresos" className="grid grid-cols-1 gap-4">
      {agency ? (
        <div>{add}</div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">Cupones impresos</h2>
            <p className="text-muted">
              Para repartir en la calle o en tu local. Cada papel vale una vez.
            </p>
          </div>
          {add}
        </div>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      {list.error && !list.data ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Skeleton className="h-40" />
      ) : list.data.length === 0 ? (
        <Empty title="Todavía no hay tandas">
          Por ejemplo, 100 papeles con 20 % menos en un tamal.
        </Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {list.data.map((b) => (
            <li key={b.batch_id}>
              <BatchCard
                batch={b}
                nameOf={agency ? nameOf : undefined}
                mine={agency || !b.agency}
                onPrint={() => setPrinting(b)}
                onCancel={() => setEnding(b)}
              />
            </li>
          ))}
        </ul>
      )}
      <Sheet open={adding} title="Nueva tanda de cupones" onClose={() => setAdding(false)} wide>
        {adding && (
          <BatchForm
            business={business}
            businesses={all}
            clientOf={(id) => clientOf?.(id) ?? client}
            create={api.create}
            onDone={async (b) => {
              setAdding(false);
              await list.reload();
              setPrinting(b);
            }}
          />
        )}
      </Sheet>
      <Sheet
        open={!!printing}
        title={printing?.title ?? ""}
        autosave
        onClose={() => setPrinting(undefined)}
        wide
      >
        {printing && <Print batch={printing} load={api.cards} nameOf={nameOf} agency={agency} />}
      </Sheet>
      <Confirm
        open={!!ending}
        title="¿Anular los papeles que faltan?"
        no="Dejarlos"
        yes="Anularlos"
        onNo={() => setEnding(undefined)}
        onYes={() => {
          const id = ending!.batch_id;
          setEnding(undefined);
          void run(async () => {
            await api.cancel(id);
            toast("Tanda anulada");
            await list.reload();
          });
        }}
      >
        Los que nadie ha guardado dejan de valer, aunque ya estén repartidos. No se puede deshacer.
        Los que ya están en una cuenta siguen valiendo.
      </Confirm>
    </section>
  );
}

function BatchCard({
  batch: b,
  nameOf,
  mine,
  onPrint,
  onCancel,
}: {
  batch: CouponBatch;
  /** La agencia junta varios negocios: se dice de quién es cada oferta. */
  nameOf?: (id: string) => string;
  /** El negocio ve lo suyo en una tanda de la agencia, pero no la imprime. */
  mine: boolean;
  onPrint: () => void;
  onCancel: () => void;
}) {
  const over = new Date(b.ends_at) <= new Date();
  const alive = !b.cancelled && !over;
  return (
    <Card className="grid h-full content-start gap-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-bold leading-tight">{b.title}</h3>
        <Badge tone={alive ? "good" : "neutral"}>
          {b.cancelled ? "Anulada" : over ? "Terminó" : "Vigente"}
        </Badge>
      </div>
      <p className="text-muted">
        {mine
          ? `${papers(b.cards)}, ${b.claimed === 1 ? "1 guardado" : `${b.claimed} guardados`} en una cuenta. `
          : "La reparte Ruta Lojana. "}
        Hasta el {longDay(b.ends_at)}.
      </p>
      <ul className="divide-y divide-line">
        {b.offers.map((o) => (
          <li key={o.offer_id} className="py-2">
            <span className="block font-semibold leading-tight">{o.title}</span>
            <span className="text-sm text-muted">
              {nameOf && `${nameOf(o.tenant_id)}. `}
              {o.quantity} {o.quantity === 1 ? "cupón" : "cupones"}, {o.claimed}{" "}
              {o.claimed === 1 ? "guardado" : "guardados"}, {o.used}{" "}
              {o.used === 1 ? "usado" : "usados"}
            </span>
          </li>
        ))}
      </ul>
      {mine && alive && (
        <div className="mt-auto flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onPrint}>
            <Printer aria-hidden="true" className="size-5" /> Imprimir
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Anular
          </Button>
        </div>
      )}
    </Card>
  );
}

const papers = (n: number) => (n === 1 ? "1 papel" : `${n} papeles`);

function Print({
  batch,
  load,
  nameOf,
  agency,
}: {
  batch: CouponBatch;
  load: (id: string) => Promise<PrintedCard[]>;
  nameOf: (id: string) => string;
  agency: boolean;
}) {
  const cards = useAsync(() => load(batch.batch_id), [load, batch.batch_id]);
  if (cards.error && !cards.data) return <LoadError error={cards.error} retry={cards.reload} />;
  if (!cards.data) return <Skeleton className="h-60" />;
  return <CouponPapers batch={batch} cards={cards.data} nameOf={nameOf} agency={agency} />;
}

interface Draft extends CouponOfferInput {
  key: number;
}

function BatchForm({
  business,
  businesses,
  clientOf,
  create,
  onDone,
}: {
  business?: Business;
  businesses: Business[];
  clientOf: (tenant: string) => ApiClient;
  create: (body: CouponBatchInput) => Promise<CouponBatch>;
  onDone: (b: CouponBatch) => Promise<void>;
}) {
  const [title, setTitle] = useState(business ? `Cupones de ${business.display_name}` : "");
  const [ends, setEnds] = useState(() => isoDay(Date.now() + 60 * DAY));
  const [offers, setOffers] = useState<Draft[]>([]);
  /** Sin tocar, los justos para que ninguna oferta se repita en un papel. */
  const [count, setCount] = useState("");
  const { touch, saved } = useSheet();
  const { busy, error, run } = useAction();
  const fewest = Math.max(0, ...offers.map((o) => o.quantity));
  const total = offers.reduce((n, o) => n + o.quantity, 0);
  const most = Math.min(total, MAX);
  const cards = count ? Number(count) : fewest;
  const each = cards ? total / cards : 0;
  const fits = cards >= fewest && cards <= most;
  const nameOf = (id: string) => businesses.find((b) => b.tenant_id === id)?.display_name ?? id;
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label="Nombre de la tanda"
          hint={business ? undefined : "Sale en el papel. Por ejemplo, Ruta del tamal."}
          required
          maxLength={80}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <TextField
          label="Valen hasta"
          type="date"
          required
          min={isoDay()}
          value={ends}
          onChange={(e) => setEnds(e.target.value)}
        />
      </div>
      <section aria-label="Ofertas" className="grid grid-cols-1 gap-3">
        <h3 className="text-xl font-bold">Ofertas</h3>
        {offers.length > 0 && (
          <ul className="divide-y divide-line rounded-card border border-line bg-surface px-4">
            {offers.map((o) => (
              <li key={o.key} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <strong className="block leading-tight">
                    {offerText({ ...o, one_unit: true })}
                  </strong>
                  <span className="text-muted">
                    {!business && `${nameOf(o.tenant_id)}, `}
                    {o.quantity === 1 ? "1 cupón" : `${o.quantity} cupones`}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-3"
                  aria-label={`Quitar ${offerText({ ...o, one_unit: true })}`}
                  onClick={() => setOffers(offers.filter((x) => x !== o))}
                >
                  <X aria-hidden="true" className="size-5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <OfferForm
          key={offers.length}
          business={business}
          businesses={businesses}
          last={offers.at(-1)}
          clientOf={clientOf}
          onAdd={(o) => {
            touch();
            setOffers([...offers, { ...o, key: Date.now() }]);
          }}
        />
      </section>
      {offers.length > 0 && (
        <section aria-label="Papeles" className="grid grid-cols-1 gap-3">
          {most > fewest && (
            <TextField
              label="¿Cuántos papeles?"
              hint={`Entre ${fewest} y ${most}. Con menos papeles, cada uno junta más ofertas.`}
              type="number"
              inputMode="numeric"
              min={fewest}
              max={most}
              value={count || String(fewest)}
              onChange={(e) => setCount(e.target.value)}
            />
          )}
          {fits && (
            <p className="rounded-control bg-ink/5 px-4 py-3">
              Salen <strong>{papers(cards)}</strong>, cada uno con su código y{" "}
              {Number.isInteger(each)
                ? each === 1
                  ? "1 oferta"
                  : `${each} ofertas`
                : `${Math.floor(each)} o ${Math.ceil(each)} ofertas`}
              .
            </p>
          )}
        </section>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button
        className="min-h-14 text-lg"
        busy={busy}
        disabled={!title.trim() || !ends || offers.length === 0 || !fits}
        onClick={() =>
          void run(async () => {
            const made = await create({
              title: title.trim(),
              ends_at: `${ends}T23:59:59-05:00`,
              cards,
              offers: offers.map(({ key: _, ...o }) => o),
            });
            saved();
            await onDone(made);
          })
        }
      >
        Crear la tanda
      </Button>
    </div>
  );
}

type Kind = "percentage" | "free" | "fixed_amount" | "two_for_one";

/** Lo que pone un negocio: en qué, cuánto y para cuántos. */
function OfferForm({
  business,
  businesses,
  last,
  clientOf,
  onAdd,
}: {
  business?: Business;
  businesses: Business[];
  /** La anterior: suelen venir varias del mismo negocio. */
  last?: CouponOfferInput;
  clientOf: (tenant: string) => ApiClient;
  onAdd: (o: CouponOfferInput) => void;
}) {
  const [tenant, setTenant] = useState(business?.tenant_id ?? last?.tenant_id ?? "");
  const [product, setProduct] = useState("");
  const [kind, setKind] = useState<Kind>("percentage");
  const [value, setValue] = useState("");
  const [quantity, setQuantity] = useState(last ? String(last.quantity) : "100");
  const client = useMemo(() => (tenant ? clientOf(tenant) : undefined), [tenant]);
  const dishes = useDishes(client);
  // Gratis o 2 × 1 necesitan decir qué plato.
  const needsDish = kind === "free" || kind === "two_for_one";
  const priced = kind === "percentage" || kind === "fixed_amount";
  const amount = kind === "free" ? 100 : Number(value.replace(",", "."));
  const many = Number(quantity);
  const ready =
    !!tenant &&
    (!needsDish || !!product) &&
    (!priced || (amount > 0 && (kind !== "percentage" || amount <= 100))) &&
    Number.isInteger(many) &&
    many >= 1 &&
    many <= MAX;
  const sorted = [...businesses].sort((a, b) => a.display_name.localeCompare(b.display_name, "es"));
  return (
    <div className="grid grid-cols-1 gap-4 rounded-card border border-line p-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!business && (
          <SelectField
            label="Negocio"
            value={tenant}
            onChange={(e) => {
              setTenant(e.target.value);
              setProduct("");
            }}
          >
            <option value="">Elige un negocio</option>
            {sorted.map((b) => (
              <option key={b.tenant_id} value={b.tenant_id}>
                {b.display_name}
              </option>
            ))}
          </SelectField>
        )}
        <SelectField
          label="¿Qué ofrece?"
          value={kind}
          onChange={(e) => setKind(e.target.value as Kind)}
        >
          <option value="percentage">Porcentaje de descuento</option>
          <option value="fixed_amount">Descuento en dólares</option>
          <option value="free">Un plato gratis</option>
          <option value="two_for_one">2 × 1</option>
        </SelectField>
        <SelectField
          label="¿En qué?"
          disabled={!tenant || dishes.loading}
          value={product}
          onChange={(e) => setProduct(e.target.value)}
        >
          <option value="">{needsDish ? "Elige el plato" : "Toda la cuenta"}</option>
          {dishes.data?.map((d) => (
            <option key={d.name}>{d.name}</option>
          ))}
        </SelectField>
        {priced && (
          <TextField
            label={kind === "percentage" ? "Porcentaje" : "Dólares"}
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ""))}
          />
        )}
        <TextField
          label="¿Cuántos cupones?"
          hint={product ? "Cada uno vale para un plato." : "Cada uno vale para una cuenta."}
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </div>
      <Button
        variant="secondary"
        className="justify-self-start"
        disabled={!ready}
        onClick={() =>
          onAdd({
            tenant_id: tenant,
            kind: kind === "free" ? "percentage" : kind,
            discount_value: kind === "two_for_one" ? null : Math.round(amount * 100) / 100,
            product_ids: dishes.data?.find((d) => d.name === product)?.ids ?? [],
            product_name: product,
            quantity: many,
          })
        }
      >
        <Plus aria-hidden="true" className="size-5" /> Agregar oferta
      </Button>
    </div>
  );
}
