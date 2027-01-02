import { money } from "@localidad/api-sdk";
import { Badge, LoadError, Skeleton, Switch, useAsync } from "@localidad/design-system";
import { does } from "@localidad/site-kit/admin";
import { SignOut, Who } from "../Layout";
import { periodText } from "../months";
import { NameForm, PasswordForm } from "../PasswordForm";
import { usePrinter } from "../print";
import { billingState, longDay, Panel, Title, type SectionProps } from "../shared";

export function AccountSection(props: SectionProps) {
  const { user } = props.ctx;
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title>Mi cuenta</Title>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Panel title="Tu sesión">
          <Who user={user} business={props.tenant.display_name} />
          <SignOut ctx={props.ctx} big />
        </Panel>
        {user.role === "tenant_admin" && <Subscription {...props} />}
        {user.role === "tenant_admin" && <NameForm ctx={props.ctx} />}
        <PasswordForm ctx={props.ctx} />
        {props.tenant.modules.includes("orders") && does(user, "despacho", "salon", "cocina") && (
          <Device />
        )}
      </div>
    </div>
  );
}

/** Lo que es de este celular, tableta o computadora, y no de la persona. */
function Device() {
  const [prints, setPrints] = usePrinter();
  return (
    <Panel title="Este equipo">
      <Switch label="Tiene una impresora de tickets" checked={prints} onChange={setPrints} />
      <p className="text-muted">
        Muestra los botones para imprimir la comanda de la cocina y la cuenta de la mesa. No hacen
        falta: todo está también en la pantalla. Ninguno de los dos es una factura.
      </p>
    </Panel>
  );
}

function Subscription({ client, tenant }: SectionProps) {
  const billing = useAsync(
    () => client.get("/api/tenants/{tenant}/billing", { params: { tenant: tenant.tenant_id } }),
    [client],
  );
  if (billing.error && !billing.data)
    return <LoadError error={billing.error} retry={billing.reload} />;
  if (!billing.data) return <Skeleton className="h-48" />;
  const b = billing.data;
  const [text, tone] = billingState[b.state];
  const payments = b.payments.filter((p) => !p.voided_at);
  return (
    <Panel title="Ruta Lojana" actions={<Badge tone={tone}>{text}</Badge>}>
      {b.state === "sin_plan" ? (
        <p className="text-muted">Tu plan se activa cuando lo acuerdes con Ruta Lojana.</p>
      ) : (
        <>
          <p>
            <strong className="text-3xl font-semibold">{money(b.monthly_price)}</strong> al mes
          </p>
          {b.paid_until && <p>Pagado hasta el {longDay(b.paid_until)}.</p>}
        </>
      )}
      {payments.length > 0 && (
        <div>
          <h3 className="mb-1 font-bold">Tus pagos</h3>
          <ul className="divide-y divide-line">
            {payments.map((p) => (
              <li key={p.payment_id} className="flex justify-between gap-4 py-2">
                <span>
                  <span className="first-letter:uppercase">
                    {p.covers_from ? periodText(p.covers_from, p.covers_until!) : "Apertura"}
                  </span>
                  <span className="block text-sm text-muted">Pagado el {longDay(p.paid_at)}</span>
                </span>
                <strong className="tabular-nums">{money(p.amount)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}
