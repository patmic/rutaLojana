import type { TenantAdmin, TenantStatus } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Card,
  LoadError,
  Notice,
  Skeleton,
  Switch,
  TextField,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { useState, type FormEvent } from "react";
import { dateTime, orNull, tenantStatus, type SectionProps } from "../shared";

export function Platform(props: SectionProps) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Status {...props} />
      <Modules {...props} />
      <Domain {...props} />
      <Admins {...props} />
    </div>
  );
}

const statusHelp: Record<TenantStatus, string> = {
  active: "El sitio está visible y su administrador puede trabajar.",
  suspended: "El sitio está oculto y su administrador solo puede consultar. Puedes reactivarlo.",
  closed:
    "El negocio salió de la plataforma. Su administrador solo puede consultar y los datos se conservan.",
};

function Status({ client, tenant, onTenant }: SectionProps) {
  const { busy, error, run } = useAction();
  const [confirming, setConfirming] = useState<TenantStatus>();
  const move = (status: TenantStatus) =>
    void run(async () => {
      onTenant(
        await client.put(
          "/api/tenants/{tenant}/status",
          { status },
          { params: { tenant: tenant.tenant_id } },
        ),
      );
      setConfirming(undefined);
    });
  const [text, tone] = tenantStatus[tenant.status];
  return (
    <Card className="grid gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">Estado</h2>
        <Badge tone={tone}>{text}</Badge>
      </div>
      <p>{statusHelp[tenant.status]}</p>
      {error && <Notice tone="bad">{error}</Notice>}
      {confirming ? (
        <div className="grid gap-3 rounded-control border border-line p-3">
          <p>
            {confirming === "closed" ? "¿Dar de baja" : "¿Suspender"}{" "}
            <strong>{tenant.display_name}</strong>? El sitio dejará de verse en segundos.
          </p>
          <div className="flex gap-2">
            <Button variant="danger" busy={busy} onClick={() => move(confirming)}>
              {confirming === "closed" ? "Dar de baja" : "Suspender"}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(undefined)}>
              Volver
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {tenant.status !== "active" && (
            <Button busy={busy} onClick={() => move("active")}>
              Reactivar
            </Button>
          )}
          {tenant.status === "active" && (
            <Button variant="secondary" onClick={() => setConfirming("suspended")}>
              Suspender
            </Button>
          )}
          {tenant.status !== "closed" && (
            <Button variant="ghost" onClick={() => setConfirming("closed")}>
              Dar de baja
            </Button>
          )}
        </div>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-2 font-semibold">Historial</summary>
        <ul className="grid gap-1 text-muted">
          {tenant.status_log.map((l) => (
            <li key={l.changed_at}>
              {dateTime(l.changed_at)}: {tenantStatus[l.new_status as TenantStatus][0]}, por{" "}
              {l.actor}
            </li>
          ))}
        </ul>
      </details>
    </Card>
  );
}

function Modules({ client, tenant, onTenant }: SectionProps) {
  const { busy, error, run } = useAction();
  return (
    <Card>
      <h2 className="mb-2 text-xl font-bold">Módulos</h2>
      <ul className="divide-y divide-line">
        {tenant.module_list.map((m) => (
          <li key={m.key} className="py-1">
            <Switch
              label={m.name}
              checked={m.enabled}
              disabled={busy}
              onChange={(enabled) =>
                void run(async () => {
                  onTenant(
                    await client.put(
                      "/api/tenants/{tenant}/modules/{module}",
                      { enabled },
                      { params: { tenant: tenant.tenant_id, module: m.key } },
                    ),
                  );
                })
              }
            />
            <p className="pb-2 text-muted">{m.description}</p>
          </li>
        ))}
      </ul>
      {error && <Notice tone="bad">{error}</Notice>}
    </Card>
  );
}

function Domain({ client, tenant, onTenant }: SectionProps) {
  const [domain, setDomain] = useState(tenant.domain ?? "");
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      onTenant(
        await client.put(
          "/api/tenants/{tenant}/domain",
          { domain: orNull(domain.toLowerCase()) },
          { params: { tenant: tenant.tenant_id } },
        ),
      );
      setSaved(true);
    });
  };
  return (
    <Card>
      <form onSubmit={submit} className="grid gap-3">
        <h2 className="text-xl font-bold">Dominio propio</h2>
        <TextField
          label="Dominio"
          placeholder="mi-negocio.com"
          hint="Sin https. Su DNS debe apuntar al servidor de Ruta Lojana."
          value={domain}
          onChange={(e) => {
            setDomain(e.target.value);
            setSaved(false);
          }}
        />
        {error && <Notice tone="bad">{error}</Notice>}
        {saved && <Notice tone="good">Dominio guardado.</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Guardar dominio
        </Button>
      </form>
    </Card>
  );
}

function Admins({ client, tenant }: SectionProps) {
  const params = { tenant: tenant.tenant_id };
  const list = useAsync(() => client.get("/api/tenants/{tenant}/admins", { params }), [client]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await client.post(
        "/api/tenants/{tenant}/admins",
        { email: email.trim(), password },
        { params },
      );
      setEmail("");
      setPassword("");
      await list.reload();
    });
  };
  return (
    <Card className="grid gap-4">
      <h2 className="text-xl font-bold">Administradores</h2>
      {list.error && !list.data ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !list.data ? (
        <Skeleton className="h-20" />
      ) : (
        <ul className="divide-y divide-line">
          {list.data.map((a) => (
            <AdminRow
              key={a.user_id}
              admin={a}
              onSave={async (is_active, newPassword) => {
                await client.put(
                  "/api/tenants/{tenant}/admins/{user}",
                  { is_active, password: newPassword },
                  { params: { ...params, user: a.user_id } },
                );
                await list.reload();
              }}
            />
          ))}
        </ul>
      )}
      <form onSubmit={add} className="grid gap-3">
        <h3 className="font-bold">Agregar administrador</h3>
        <TextField
          label="Correo"
          type="email"
          required
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          label="Contraseña"
          type="password"
          required
          minLength={10}
          hint="Mínimo 10 caracteres."
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Agregar
        </Button>
      </form>
    </Card>
  );
}

function AdminRow({
  admin,
  onSave,
}: {
  admin: TenantAdmin;
  onSave: (active: boolean, password: string | null) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [changing, setChanging] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <li className="grid gap-1 py-2">
      <Switch
        label={admin.email}
        checked={admin.is_active}
        disabled={busy}
        onChange={(on) => void run(() => onSave(on, null))}
      />
      {changing ? (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await onSave(admin.is_active, password);
              setPassword("");
              setChanging(false);
            });
          }}
        >
          <TextField
            label="Contraseña nueva"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" size="sm" busy={busy} className="justify-self-start">
            Guardar contraseña
          </Button>
        </form>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => setChanging(true)}
        >
          Cambiar contraseña
        </Button>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
    </li>
  );
}
