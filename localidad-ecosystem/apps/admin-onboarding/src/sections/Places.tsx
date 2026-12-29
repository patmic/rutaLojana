import type { ApiClient, Location, LocationInput } from "@localidad/api-sdk";
import {
  Button,
  LoadError,
  Notice,
  Sheet,
  Skeleton,
  TextArea,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { localPhone, normalizePhone } from "@localidad/site-kit";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { HoursEditor } from "../HoursEditor";
import { LocationPicker } from "../LocationPicker";
import { ProfileFields, profileInput, profileOf } from "../ProfileFields";
import { DeleteButton, orNull, Panel, Title, type SectionProps } from "../shared";

export function Places(props: SectionProps) {
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title>Local y horarios</Title>
      <Hours {...props} />
      <Profile {...props} />
      <Locations {...props} />
      <About {...props} />
    </div>
  );
}

function Hours({ client, tenant, onTenant }: SectionProps) {
  const [hours, setHours] = useState(tenant.opening_hours);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      onTenant(
        await client.put(
          "/api/tenants/{tenant}/hours",
          { opening_hours: hours },
          { params: { tenant: tenant.tenant_id } },
        ),
      );
      toast("Horario guardado");
    });
  };
  return (
    <Panel title="Horario" hint="Con esto tus clientes ven si estás abierto ahora.">
      <form onSubmit={submit} className="grid gap-4">
        <HoursEditor value={hours} onChange={setHours} />
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Guardar horario
        </Button>
      </form>
    </Panel>
  );
}

function Profile({ client, tenant, onTenant }: SectionProps) {
  const [profile, setProfile] = useState(() => profileOf(tenant));
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      onTenant(
        await client.put("/api/tenants/{tenant}/profile", profileInput(profile), {
          params: { tenant: tenant.tenant_id },
        }),
      );
      toast("Datos guardados");
    });
  };
  return (
    <Panel title="Datos y ubicación">
      <form onSubmit={submit} className="grid gap-4">
        <ProfileFields value={profile} onChange={setProfile} />
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Guardar datos
        </Button>
      </form>
    </Panel>
  );
}

function Locations({ client, tenant, onTenant }: SectionProps) {
  const params = { tenant: tenant.tenant_id };
  const list = useAsync(() => client.get("/api/tenants/{tenant}/locations", { params }), [client]);
  const [editing, setEditing] = useState<Location | "new">();
  return (
    <Panel
      title="Otros locales"
      hint="Si atiendes en más de un lugar. La carta es la misma, y en Menú marcas qué no hay en cada uno."
      actions={
        <Button variant="secondary" size="sm" onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" className="size-4" /> Local
        </Button>
      }
    >
      {list.error && !list.data ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Skeleton className="h-16" />
      ) : (
        list.data.length > 0 && (
          <ul className="-my-1 divide-y divide-line">
            {list.data.map((l) => (
              <li key={l.location_id}>
                <button
                  type="button"
                  onClick={() => setEditing(l)}
                  className="grid min-h-14 w-full content-center text-left"
                >
                  <strong>{l.name}</strong>
                  <span className="text-muted">{l.address}</span>
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      <Sheet
        open={!!editing}
        title={editing === "new" ? "Nuevo local" : "Editar local"}
        onClose={() => setEditing(undefined)}
        wide
      >
        {editing && (
          <LocationForm
            client={client}
            tenant={tenant.tenant_id}
            item={editing === "new" ? undefined : editing}
            onDone={async (text) => {
              setEditing(undefined);
              toast(text);
              // Las demás secciones también cambian: mesas, pedidos y menú son por local.
              onTenant(await client.get("/api/tenants/{tenant}", { params }));
              await list.reload();
            }}
          />
        )}
      </Sheet>
    </Panel>
  );
}

function LocationForm({
  client,
  tenant,
  item,
  onDone,
}: {
  client: ApiClient;
  tenant: string;
  item?: Location;
  onDone: (text: string) => Promise<void>;
}) {
  const [f, setF] = useState<LocationInput>({
    name: item?.name ?? "",
    address: item?.address ?? "",
    phone: item?.phone ? localPhone(item.phone) : "",
    latitude: item?.latitude ?? null,
    longitude: item?.longitude ?? null,
    opening_hours: item?.opening_hours ?? {},
  });
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const phone = orNull(f.phone ?? "");
    const body = { ...f, phone: phone && normalizePhone(phone) };
    void run(async () => {
      if (item)
        await client.put("/api/tenants/{tenant}/locations/{id}", body, {
          params: { tenant, id: item.location_id },
        });
      else await client.post("/api/tenants/{tenant}/locations", body, { params: { tenant } });
      await onDone("Local guardado");
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Nombre"
          placeholder="Local del parque"
          required
          maxLength={80}
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
        <TextField
          label="Teléfono (opcional)"
          type="tel"
          value={f.phone ?? ""}
          onChange={(e) => setF({ ...f, phone: e.target.value })}
        />
        <TextField
          label="Dirección"
          required
          fieldClass="sm:col-span-2"
          maxLength={200}
          value={f.address}
          onChange={(e) => setF({ ...f, address: e.target.value })}
        />
      </div>
      <LocationPicker
        latitude={f.latitude}
        longitude={f.longitude}
        onChange={(latitude, longitude) => setF({ ...f, latitude, longitude })}
      />
      <HoursEditor
        value={f.opening_hours}
        onChange={(opening_hours) => setF({ ...f, opening_hours })}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex justify-between gap-3">
        <Button type="submit" busy={busy}>
          Guardar local
        </Button>
        {item && (
          <DeleteButton
            busy={busy}
            onDelete={() =>
              void run(async () => {
                await client.delete("/api/tenants/{tenant}/locations/{id}", {
                  params: { tenant, id: item.location_id },
                });
                await onDone("Local borrado");
              })
            }
          />
        )}
      </div>
    </form>
  );
}

function About({ client, tenant, onTenant }: SectionProps) {
  const { content } = tenant;
  const [about, setAbout] = useState(content.about ?? "");
  const [social, setSocial] = useState(content.social ?? {});
  const { busy, error, run } = useAction();
  const link = (key: "instagram" | "facebook" | "tiktok") => ({
    type: "url",
    value: social[key] ?? "",
    onChange: (e: { target: { value: string } }) => setSocial({ ...social, [key]: e.target.value }),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      onTenant(
        await client.put(
          "/api/tenants/{tenant}/config",
          { theme: tenant.theme, content: { ...content, about: about.trim(), social } },
          { params: { tenant: tenant.tenant_id } },
        ),
      );
      toast("Historia y redes guardadas");
    });
  };
  return (
    <Panel title="Tu historia y redes" hint="Aparecen al final de tu página.">
      <form onSubmit={submit} className="grid gap-4">
        <TextArea
          label="Sobre el negocio"
          placeholder="Quiénes son, desde cuándo y qué los hace distintos"
          maxLength={600}
          value={about}
          onChange={(e) => setAbout(e.target.value)}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            label="Instagram"
            placeholder="https://instagram.com/…"
            {...link("instagram")}
          />
          <TextField label="Facebook" placeholder="https://facebook.com/…" {...link("facebook")} />
          <TextField label="TikTok" placeholder="https://tiktok.com/@…" {...link("tiktok")} />
        </div>
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Guardar
        </Button>
      </form>
    </Panel>
  );
}
