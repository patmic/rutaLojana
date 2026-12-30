import { whatsappUrl, type Customer } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  buttonClass,
  Empty,
  LoadError,
  Notice,
  Sheet,
  Skeleton,
  Tabs,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { localPhone } from "@localidad/site-kit";
import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { dateTime, Title, type SectionProps } from "../shared";
import { Reviews } from "./Reviews";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function Customers(props: SectionProps) {
  const [tab, setTab] = useState<"people" | "reviews">("people");
  const rates = props.tenant.modules.some((m) => m === "orders" || m === "reservations");
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title>Clientes</Title>
      {rates && (
        <Tabs
          label="Clientes"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "people", label: "Personas" },
            { key: "reviews", label: "Opiniones" },
          ]}
        />
      )}
      {tab === "reviews" ? <Reviews client={props.client} /> : <People {...props} />}
    </div>
  );
}

function People({ client, tenant }: SectionProps) {
  const params = { tenant: tenant.tenant_id };
  const list = useAsync(() => client.get("/api/tenants/{tenant}/customers", { params }), [client]);
  const [search, setSearch] = useState("");
  const [blocking, setBlocking] = useState<Customer>();
  const block = async (c: Customer, blocked: boolean, reason = "") => {
    await client.put(
      "/api/tenants/{tenant}/customers/{customer}/block",
      { blocked, reason },
      { params: { ...params, customer: c.customer_id } },
    );
    setBlocking(undefined);
    toast(blocked ? `${c.name} ya no puede pedir ni reservar` : `${c.name} puede volver a pedir`);
    await list.reload();
  };
  const words = plain(search.trim());
  const found = list.data?.filter((c) =>
    plain(`${c.name} ${c.email} ${localPhone(c.phone)}`).includes(words),
  );
  return (
    <div className="grid grid-cols-1 gap-5">
      {list.error && !list.data ? (
        <LoadError error={list.error} retry={list.reload} />
      ) : !found ? (
        <Skeleton className="h-40" />
      ) : list.data!.length === 0 ? (
        <Empty title="Aún no hay clientes">
          Aparecen aquí cuando piden, reservan o abren su tarjeta en tu página.
        </Empty>
      ) : (
        <>
          <TextField
            label="Buscar por nombre, correo o celular"
            type="search"
            fieldClass="max-w-md"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {found.length === 0 && <Empty title="Nadie coincide con esa búsqueda" />}
          <ul className="divide-y divide-line rounded-card border border-line bg-surface px-4 empty:hidden">
            {found.map((c) => (
              <Row key={c.customer_id} c={c} business={tenant.display_name}>
                {c.blocked_at ? (
                  <Unblock onClick={() => block(c, false)} />
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setBlocking(c)}>
                    Bloquear
                  </Button>
                )}
              </Row>
            ))}
          </ul>
        </>
      )}
      <Sheet
        open={!!blocking}
        title={`¿Bloquear a ${blocking?.name ?? ""}?`}
        onClose={() => setBlocking(undefined)}
      >
        {blocking && <BlockForm onBlock={(reason) => block(blocking, true, reason)} />}
      </Sheet>
    </div>
  );
}

function Row({
  c,
  business,
  children,
}: {
  c: Customer;
  business: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex items-center gap-2">
          <strong className="truncate">{c.name}</strong>
          {c.blocked_at && <Badge tone="bad">Bloqueado</Badge>}
        </p>
        <p className="truncate text-muted">
          {localPhone(c.phone)}, {c.email}
        </p>
        <p className="text-sm text-muted">
          {c.blocked_at && c.blocked_reason
            ? `Motivo: ${c.blocked_reason}`
            : `Última visita: ${dateTime(c.last_seen)}`}
        </p>
      </div>
      <a
        href={whatsappUrl(c.phone, `Hola ${c.name}, te escribimos de ${business}.`)}
        target="_blank"
        rel="noreferrer"
        aria-label={`Escribir a ${c.name} por WhatsApp`}
        className={buttonClass("secondary", "sm")}
      >
        <MessageCircle aria-hidden="true" className="size-5" /> WhatsApp
      </a>
      {children}
    </li>
  );
}

function Unblock({ onClick }: { onClick: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <Button variant="secondary" size="sm" busy={busy} onClick={() => void run(onClick)}>
        Desbloquear
      </Button>
      {error && <Notice tone="bad">{error}</Notice>}
    </>
  );
}

function BlockForm({ onBlock }: { onBlock: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => onBlock(reason.trim()));
      }}
    >
      <p>
        No podrá pedir ni reservar en tu negocio. En los demás negocios de la ruta no cambia nada, y
        puedes desbloquearlo cuando quieras.
      </p>
      <TextField
        label="Motivo"
        hint="Solo lo ve tu equipo."
        placeholder="Reservó tres veces y no vino"
        maxLength={200}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" variant="danger" busy={busy} className="justify-self-start">
        Bloquear
      </Button>
    </form>
  );
}
