import { whatsappUrl, type ApiClient, type Customer } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  buttonClass,
  Card,
  Empty,
  LoadError,
  Notice,
  Skeleton,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { dateTime, type SectionProps } from "../shared";

export function Customers({ client, tenant }: SectionProps) {
  const list = useAsync(
    () => client.get("/api/tenants/{tenant}/customers", { params: { tenant: tenant.tenant_id } }),
    [client],
  );
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-40" />;
  if (list.data.length === 0)
    return (
      <Empty title="Aún no hay clientes">
        Aparecen aquí cuando entran con su cuenta en tu sitio.
      </Empty>
    );
  return (
    <ul className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
      {list.data.map((c) => (
        <li key={c.customer_id}>
          <CustomerCard
            c={c}
            client={client}
            tenantId={tenant.tenant_id}
            business={tenant.display_name}
            onChange={list.reload}
          />
        </li>
      ))}
    </ul>
  );
}

function CustomerCard({
  c,
  client,
  tenantId,
  business,
  onChange,
}: {
  c: Customer;
  client: ApiClient;
  tenantId: string;
  business: string;
  onChange: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useAction();
  const block = (blocked: boolean) =>
    void run(async () => {
      await client.put(
        "/api/tenants/{tenant}/customers/{customer}/block",
        { blocked },
        { params: { tenant: tenantId, customer: c.customer_id } },
      );
      setAsking(false);
      await onChange();
    });
  return (
    <Card className="grid gap-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{c.name}</p>
          <p className="truncate text-muted">{c.email}</p>
          <p className="text-muted">Última visita: {dateTime(c.last_seen)}</p>
        </div>
        <a
          href={whatsappUrl(c.phone, `Hola ${c.name}, te escribimos de ${business}.`)}
          target="_blank"
          rel="noreferrer"
          aria-label={`Escribir a ${c.name} por WhatsApp`}
          className={buttonClass("secondary", "md", "px-3")}
        >
          <MessageCircle aria-hidden="true" className="size-5" />
        </a>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {asking ? (
        <div className="grid gap-2">
          <p>
            {c.name} no podrá pedir, reservar ni ver cupones en {business}. Lo que ya tiene en curso
            sigue igual.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" size="sm" busy={busy} onClick={() => block(true)}>
              Sí, bloquear
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>
              Volver
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          {c.blocked ? <Badge tone="bad">Bloqueado</Badge> : <span />}
          <Button
            variant="ghost"
            size="sm"
            busy={busy}
            aria-label={`${c.blocked ? "Desbloquear" : "Bloquear"} a ${c.name}`}
            onClick={() => (c.blocked ? block(false) : setAsking(true))}
          >
            {c.blocked ? "Desbloquear" : "Bloquear"}
          </Button>
        </div>
      )}
    </Card>
  );
}
