import type { ApiClient, StaffJob, StaffMember } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  ChoiceGroup,
  Empty,
  LoadError,
  Notice,
  Sheet,
  Skeleton,
  Switch,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { placeKey, type Place } from "@localidad/site-kit";
import { jobNames } from "@localidad/site-kit/admin";
import { ChefHat, ConciergeBell, PackageCheck, Plus, Star, Utensils } from "lucide-react";
import { useState, type FormEvent } from "react";
import { tenantPlaces } from "../places";
import { Title, type SectionProps } from "../shared";

const jobs: Record<StaffJob, { label: string; hint: string }> = {
  despacho: {
    label: jobNames.despacho,
    hint: "El pedido completo: confirmar, cocina, entrega, cobro, caja y premios",
  },
  salon: { label: jobNames.salon, hint: "Mesas, pedidos, cobro, reservas y premios" },
  recepcion: {
    label: jobNames.recepcion,
    hint: "Recibe y sienta: reservas, mesas y premios. No cobra",
  },
  cocina: { label: jobNames.cocina, hint: "Solo la pantalla de cocina" },
};

export function Staff({ client, tenant }: SectionProps) {
  const params = { tenant: tenant.tenant_id };
  const list = useAsync(() => client.get("/api/tenants/{tenant}/staff", { params }), [client]);
  const [editing, setEditing] = useState<StaffMember | "new">();
  const places = tenantPlaces(tenant);
  const where = (m: StaffMember) =>
    m.places.length
      ? places
          .filter((p) => m.places.includes(placeKey(p.id)))
          .map((p) => p.name)
          .join(", ")
      : "Todos los locales";
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" className="size-5" /> Persona
          </Button>
        }
      >
        Equipo
      </Title>
      {list.error && !list.data ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Skeleton className="h-40" />
      ) : list.data.length === 0 ? (
        <Empty title="Trabajas solo por ahora">
          Dale a cada persona su propia entrada. Ven solo lo que necesitan para atender: ni tus
          ventas, ni tus ajustes.
        </Empty>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface px-4">
          {list.data.map((m) => (
            <li key={m.user_id}>
              <button
                type="button"
                onClick={() => setEditing(m)}
                className="flex min-h-16 w-full items-center gap-4 py-2.5 text-left"
              >
                <span className="min-w-0 flex-1">
                  <strong className="block truncate">{m.name}</strong>
                  <span className="block truncate text-muted">{m.email}</span>
                  {places.length > 1 && <span className="block truncate text-sm">{where(m)}</span>}
                </span>
                {!m.is_active && <Badge>Sin acceso</Badge>}
                <span className="flex max-w-[50%] flex-wrap items-center justify-end gap-1.5">
                  <Badge tone="primary">
                    {m.other_jobs.length > 0 && (
                      <Star aria-label="Principal:" className="mr-1 inline size-3.5 fill-current" />
                    )}
                    {jobs[m.job].label}
                  </Badge>
                  {m.other_jobs.map((j) => (
                    <Badge key={j}>{jobs[j].label}</Badge>
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Sheet
        open={!!editing}
        title={editing === "new" ? "Nueva persona" : "Editar persona"}
        onClose={() => setEditing(undefined)}
      >
        {editing && (
          <StaffForm
            client={client}
            tenant={tenant.tenant_id}
            places={places}
            item={editing === "new" ? undefined : editing}
            onDone={async () => {
              setEditing(undefined);
              toast("Equipo actualizado");
              await list.reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function StaffForm({
  client,
  tenant,
  places,
  item,
  onDone,
}: {
  client: ApiClient;
  tenant: string;
  places: Place[];
  item?: StaffMember;
  onDone: () => Promise<void>;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [job, setJob] = useState<StaffJob>(item?.job ?? "despacho");
  const [others, setOthers] = useState<StaffJob[]>(item?.other_jobs ?? []);
  const [active, setActive] = useState(item?.is_active ?? true);
  // Vacío es en todos los locales, también en los que se abran después.
  const [at, setAt] = useState<string[]>(item?.places ?? []);
  const [some, setSome] = useState(at.length > 0);
  const nowhere = some && at.length === 0;
  const { busy, error, run, setError } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (nowhere) return setError("Marca al menos un local donde trabaja.");
    const mine = some ? at : [];
    const other_jobs = others.filter((j) => j !== job);
    void run(async () => {
      if (item)
        await client.put(
          "/api/tenants/{tenant}/staff/{user}",
          {
            name: name.trim(),
            job,
            other_jobs,
            is_active: active,
            password: password || null,
            places: mine,
          },
          { params: { tenant, user: item.user_id } },
        );
      else
        await client.post(
          "/api/tenants/{tenant}/staff",
          { name: name.trim(), email: email.trim(), password, job, other_jobs, places: mine },
          { params: { tenant } },
        );
      await onDone();
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        required
        maxLength={120}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div>
        <p className="mb-1 text-sm font-semibold">Puesto principal</p>
        <ChoiceGroup<StaffJob>
          label="Puesto principal"
          value={job}
          onChange={setJob}
          columns={1}
          options={[
            {
              key: "despacho",
              ...jobs.despacho,
              icon: <PackageCheck aria-hidden="true" className="size-6 shrink-0" />,
            },
            {
              key: "salon",
              ...jobs.salon,
              icon: <Utensils aria-hidden="true" className="size-6 shrink-0" />,
            },
            {
              key: "recepcion",
              ...jobs.recepcion,
              icon: <ConciergeBell aria-hidden="true" className="size-6 shrink-0" />,
            },
            {
              key: "cocina",
              ...jobs.cocina,
              icon: <ChefHat aria-hidden="true" className="size-6 shrink-0" />,
            },
          ]}
        />
      </div>
      <fieldset className="grid gap-1 rounded-control bg-ink/5 p-3">
        <legend className="float-left mb-1 text-sm font-semibold">También cubre</legend>
        {(Object.keys(jobs) as StaffJob[])
          .filter((j) => j !== job)
          .map((j) => (
            <Switch
              key={j}
              label={jobs[j].label}
              checked={others.includes(j)}
              onChange={(on) => setOthers((x) => (on ? [...x, j] : x.filter((o) => o !== j)))}
            />
          ))}
        <p className="text-sm text-muted">
          Entra con todo lo de sus puestos. El panel se abre en el principal, y con ese firma en la
          bitácora.
        </p>
      </fieldset>
      {places.length > 1 && (
        <fieldset className="grid gap-1 rounded-control bg-ink/5 p-3">
          <legend className="float-left mb-1 text-sm font-semibold">Dónde trabaja</legend>
          <Switch label="En todos los locales" checked={!some} onChange={(all) => setSome(!all)} />
          {some &&
            places.map((p) => {
              const key = placeKey(p.id);
              return (
                <Switch
                  key={key}
                  label={p.name}
                  checked={at.includes(key)}
                  onChange={(on) => setAt((x) => (on ? [...x, key] : x.filter((k) => k !== key)))}
                />
              );
            })}
          <p className="text-sm text-muted">
            {some
              ? "Solo ve las mesas, los pedidos y las reservas de los que marques. Si rota, marca todos los que le tocan."
              : "Ve los pedidos de todos, y en su pantalla elige cuál atiende."}
          </p>
        </fieldset>
      )}
      {!item && (
        <TextField
          label="Correo para entrar"
          type="email"
          required
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      )}
      <TextField
        label={item ? "Contraseña nueva (opcional)" : "Contraseña"}
        type="password"
        required={!item}
        minLength={10}
        hint="Mínimo 10 caracteres."
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {item && <Switch label="Puede entrar" checked={active} onChange={setActive} />}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} className="justify-self-start">
        Guardar
      </Button>
    </form>
  );
}
