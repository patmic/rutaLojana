import { whatsappUrl } from "@localidad/api-sdk";
import { buttonClass, Card, Empty, LoadError, Skeleton, useAsync } from "@localidad/design-system";
import { MessageCircle } from "lucide-react";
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
    <ul className="grid gap-3 md:grid-cols-2">
      {list.data.map((c) => (
        <li key={c.customer_id}>
          <Card className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{c.name}</p>
              <p className="truncate text-muted">{c.email}</p>
              <p className="text-muted">Última visita: {dateTime(c.last_seen)}</p>
            </div>
            <a
              href={whatsappUrl(
                c.phone,
                `Hola ${c.name}, te escribimos de ${tenant.display_name}.`,
              )}
              target="_blank"
              rel="noreferrer"
              aria-label={`Escribir a ${c.name} por WhatsApp`}
              className={buttonClass("secondary", "md", "px-3")}
            >
              <MessageCircle aria-hidden="true" className="size-5" />
            </a>
          </Card>
        </li>
      ))}
    </ul>
  );
}
