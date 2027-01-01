import type { ApiClient, Promotion, PromotionInput } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Card,
  Empty,
  LoadError,
  Notice,
  SelectField,
  Sheet,
  Skeleton,
  Switch,
  TextArea,
  TextField,
  toast,
  useAction,
  useAsync,
  type Tone,
} from "@localidad/design-system";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Batches } from "../Batches";
import { offerText } from "../Coupons";
import { useDishes } from "../dishes";
import { dateTime, DeleteButton, orNull, Title, type SectionProps } from "../shared";

const validity: Record<Promotion["validity"], [string, Tone]> = {
  current: ["Vigente", "good"],
  scheduled: ["Programada", "warn"],
  paused: ["En pausa", "neutral"],
  expired: ["Terminada", "neutral"],
};
const kinds: Record<Promotion["kind"], string> = {
  percentage: "Porcentaje de descuento",
  fixed_amount: "Descuento en dólares",
  two_for_one: "2 × 1",
  announcement: "Anuncio",
};

export function Promos({ client, tenant }: SectionProps) {
  const list = useAsync(() => client.get("/api/promos"), [client]);
  // Sin el módulo de pedidos no hay dónde usarlos, y la promoción se ve igual.
  const counts = useAsync(
    () => client.get("/api/orders/coupons/summary").catch(() => []),
    [client, list.data],
  );
  const countOf = (p: Promotion) => counts.data?.find((c) => c.promotion_id === p.promotion_id);
  const [editing, setEditing] = useState<Promotion | "new">();
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-40" />;
  return (
    <div className="grid grid-cols-1 gap-4">
      <Title
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" className="size-5" /> Promoción
          </Button>
        }
      >
        Promociones
      </Title>
      {list.data.length === 0 && (
        <Empty title="Aún no tienes promociones">
          Aparecen arriba de tu carta mientras estén vigentes.
        </Empty>
      )}
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {list.data.map((p) => (
          <li key={p.promotion_id}>
            <Card className="grid h-full gap-2">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-bold">{p.title}</h2>
                <Badge tone={validity[p.validity][1]}>{validity[p.validity][0]}</Badge>
              </div>
              <p>
                {p.kind === "announcement" ? kinds[p.kind] : offerText(p)}
                {p.coupon_code && (
                  <>
                    . Cupón <strong>{p.coupon_code}</strong>
                  </>
                )}
              </p>
              {p.coupon_code && counts.data && (
                <p>
                  Entregados <strong>{countOf(p)?.claimed ?? 0}</strong>
                  {p.coupon_limit !== null && ` de ${p.coupon_limit}`}, usados{" "}
                  <strong>{countOf(p)?.used ?? 0}</strong>
                </p>
              )}
              <p className="text-muted">
                {dateTime(p.starts_at)} a {dateTime(p.ends_at)}
              </p>
              <Button
                variant="secondary"
                className="mt-auto justify-self-start"
                onClick={() => setEditing(p)}
              >
                Editar
              </Button>
            </Card>
          </li>
        ))}
      </ul>
      {tenant.modules.includes("orders") && (
        <Batches
          client={client}
          business={{ tenant_id: tenant.tenant_id, display_name: tenant.display_name }}
        />
      )}
      <Sheet
        open={!!editing}
        title={editing === "new" ? "Nueva promoción" : "Editar promoción"}
        onClose={() => setEditing(undefined)}
      >
        {editing && (
          <PromoForm
            client={client}
            item={editing === "new" ? undefined : editing}
            onDone={async () => {
              setEditing(undefined);
              await list.reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

const local = (d: Date) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function PromoForm({
  client,
  item,
  onDone,
}: {
  client: ApiClient;
  item?: Promotion;
  onDone: () => Promise<void>;
}) {
  const [f, setF] = useState({
    title: item?.title ?? "",
    description: item?.description ?? "",
    kind: item?.kind ?? ("percentage" as Promotion["kind"]),
    discount: item?.discount_value != null ? String(item.discount_value) : "",
    coupon: item?.coupon_code ?? "",
    limit: item?.coupon_limit ? String(item.coupon_limit) : "",
    starts: local(item ? new Date(item.starts_at) : new Date()),
    ends: local(item ? new Date(item.ends_at) : new Date(Date.now() + 7 * 864e5)),
    active: item?.is_active ?? true,
    product: item?.product_name ?? "",
    one: item?.one_unit ?? true,
    animation: (item?.banner.animation ?? "slide-in") as PromotionInput["animation"],
  });
  const { busy, error, run } = useAction();
  const text = (
    key:
      | "title"
      | "description"
      | "kind"
      | "discount"
      | "coupon"
      | "limit"
      | "product"
      | "starts"
      | "ends"
      | "animation",
  ) => ({
    value: f[key],
    onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [key]: e.target.value })),
  });
  const discounted = f.kind === "percentage" || f.kind === "fixed_amount";
  const dishes = useDishes(client);
  // Un plato que ya no está en el menú se conserva mientras no lo cambien.
  const options = [
    ...new Set([...(dishes.data ?? []).map((d) => d.name), ...(f.product ? [f.product] : [])]),
  ];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body: PromotionInput = {
      title: f.title.trim(),
      description: f.description.trim(),
      kind: f.kind,
      discount_value: discounted ? Number(f.discount) : null,
      coupon_code: orNull(f.coupon.toUpperCase()),
      coupon_limit: f.coupon.trim() && f.limit ? Number(f.limit) : null,
      product_name: f.kind === "announcement" ? "" : f.product,
      product_ids:
        f.kind === "announcement" || !f.product
          ? []
          : (dishes.data?.find((d) => d.name === f.product)?.ids ?? item?.product_ids ?? []),
      one_unit: f.one,
      starts_at: new Date(f.starts).toISOString(),
      ends_at: new Date(f.ends).toISOString(),
      is_active: f.active,
      animation: f.animation,
    };
    void run(async () => {
      if (item) await client.put("/api/promos/{id}", body, { params: { id: item.promotion_id } });
      else await client.post("/api/promos", body);
      toast("Promoción guardada");
      await onDone();
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField label="Título" required maxLength={120} {...text("title")} />
      <TextArea label="Descripción" maxLength={500} {...text("description")} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField label="Tipo" {...text("kind")}>
          {Object.entries(kinds).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </SelectField>
        {f.kind !== "announcement" && (
          <SelectField label="¿En qué?" {...text("product")}>
            <option value="">Toda la cuenta</option>
            {options.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </SelectField>
        )}
        {discounted && (
          <TextField
            label={f.kind === "percentage" ? "Porcentaje" : "Dólares"}
            type="number"
            inputMode="decimal"
            required
            min={0.01}
            max={f.kind === "percentage" ? 100 : undefined}
            step="0.01"
            {...text("discount")}
          />
        )}
        <TextField
          label="Cupón (opcional)"
          hint="El cliente lo reclama en la app, uno por persona. Tu equipo también lo puede dar."
          maxLength={30}
          {...text("coupon")}
        />
        {f.coupon.trim() && f.kind !== "announcement" && (
          <TextField
            label="¿Cuántos cupones hay? (opcional)"
            hint="Vacío: sin límite."
            type="number"
            inputMode="numeric"
            min={1}
            max={100000}
            step="1"
            {...text("limit")}
          />
        )}
        <SelectField label="Animación" {...text("animation")}>
          <option value="slide-in">Entra de lado</option>
          <option value="fade">Aparece</option>
          <option value="pulse">Resalta</option>
        </SelectField>
        <TextField label="Empieza" type="datetime-local" required {...text("starts")} />
        <TextField
          label="Termina"
          type="datetime-local"
          required
          min={f.starts}
          {...text("ends")}
        />
      </div>
      {f.product && f.kind !== "announcement" && (
        <Switch
          label={f.kind === "two_for_one" ? "Solo un par por cuenta" : "Solo un plato por cuenta"}
          checked={f.one}
          onChange={(one) => setF((x) => ({ ...x, one }))}
        />
      )}
      <Switch
        label="Activa"
        checked={f.active}
        onChange={(active) => setF((x) => ({ ...x, active }))}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex justify-between gap-3">
        <Button type="submit" busy={busy}>
          Guardar promoción
        </Button>
        {item && (
          <DeleteButton
            busy={busy}
            onDelete={() =>
              void run(async () => {
                await client.delete("/api/promos/{id}", { params: { id: item.promotion_id } });
                await onDone();
              })
            }
          />
        )}
      </div>
    </form>
  );
}
