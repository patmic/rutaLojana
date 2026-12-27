import {
  Badge,
  Button,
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
} from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { DeleteButton, isoDay, longDay, Title } from "../shared";

const DAY = 86_400_000;

/** Puestos pagados: el negocio sale primero en el portal, marcado como promocionado. */
export function FeaturedPage({ ctx }: { ctx: AdminContext }) {
  const client = ctx.client();
  const list = useAsync(() => client.get("/api/featured"), [ctx]);
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" className="size-5" /> Destacar negocio
          </Button>
        }
      >
        Destacados
      </Title>
      <p className="max-w-prose text-muted">
        Salen primero en la lista y con borde dorado en el mapa. Siempre dicen “Promocionado”: la
        gente sabe que es publicidad.
      </p>
      {error && <Notice tone="bad">{error}</Notice>}
      {list.error && !list.data ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Skeleton className="h-40" />
      ) : list.data.length === 0 ? (
        <Empty title="Nadie está destacado">Todos aparecen en el mismo orden.</Empty>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface px-4">
          {list.data.map((f) => (
            <li key={f.featured_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <span className="min-w-0 flex-1 basis-60">
                <strong className="block text-lg">{f.display_name}</strong>
                <span className="text-muted">
                  Del {longDay(f.starts_at)} al {longDay(f.ends_at)}
                </span>
              </span>
              <Badge tone={f.is_current ? "good" : "neutral"}>
                {f.is_current
                  ? "En el portal"
                  : new Date(f.starts_at) > new Date()
                    ? "Programado"
                    : "Terminó"}
              </Badge>
              <DeleteButton
                busy={busy}
                onDelete={() =>
                  void run(async () => {
                    await client.delete("/api/featured/{id}", {
                      params: { id: String(f.featured_id) },
                    });
                    await list.reload();
                  })
                }
              >
                Quitar
              </DeleteButton>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={adding} title="Destacar un negocio" onClose={() => setAdding(false)}>
        {adding && (
          <FeaturedForm
            ctx={ctx}
            onDone={async () => {
              setAdding(false);
              toast("Negocio destacado");
              await list.reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function FeaturedForm({ ctx, onDone }: { ctx: AdminContext; onDone: () => Promise<void> }) {
  const tenants = useAsync(() => ctx.client().get("/api/tenants"), [ctx]);
  const [tenant, setTenant] = useState("");
  const [from, setFrom] = useState(() => isoDay());
  const [to, setTo] = useState(() => isoDay(Date.now() + 30 * DAY));
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await ctx.client().post("/api/featured", {
        tenant_id: tenant,
        starts_at: `${from}T00:00:00-05:00`,
        ends_at: `${to}T23:59:59-05:00`,
      });
      await onDone();
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <SelectField
        label="Negocio"
        required
        value={tenant}
        onChange={(e) => setTenant(e.target.value)}
      >
        <option value="">Elige un negocio</option>
        {tenants.data
          ?.filter((t) => t.status === "active")
          .map((t) => (
            <option key={t.tenant_id} value={t.tenant_id}>
              {t.display_name}
            </option>
          ))}
      </SelectField>
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="Desde"
          type="date"
          required
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <TextField
          label="Hasta"
          type="date"
          required
          min={from}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} className="justify-self-start">
        Destacar
      </Button>
    </form>
  );
}
