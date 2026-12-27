import {
  money,
  type Billing as BillingData,
  type Payment,
  type PaymentConcept,
  type SubscriptionMethod,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  LoadError,
  Notice,
  SelectField,
  Sheet,
  Skeleton,
  TextArea,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { useState, type FormEvent } from "react";
import { billingState, DeleteButton, isoDay, longDay, Panel, type SectionProps } from "./shared";

const methods: Record<SubscriptionMethod, string> = {
  transfer: "Transferencia",
  cash: "Efectivo",
  qr: "QR",
  other: "Otro",
};

/** Suscripción del negocio con Ruta Lojana. Solo la ve y la cambia el superAdmin. */
export function Billing({ client, tenant }: Pick<SectionProps, "client" | "tenant">) {
  const params = { tenant: tenant.tenant_id };
  const billing = useAsync(() => client.get("/api/tenants/{tenant}/billing", { params }), [client]);
  const [open, setOpen] = useState<"plan" | "payment">();
  if (billing.error && !billing.data)
    return <LoadError error={billing.error} retry={billing.reload} />;
  if (!billing.data) return <Skeleton className="h-60" />;
  const b = billing.data;
  const [text, tone] = billingState[b.state];
  const none = b.state === "sin_plan";
  const done = async (message: string) => {
    setOpen(undefined);
    toast(message);
    await billing.reload();
  };
  return (
    <Panel title="Suscripción" actions={<Badge tone={tone}>{text}</Badge>}>
      {none ? (
        <p className="text-muted">Todavía no tiene un plan acordado.</p>
      ) : (
        <p>
          {money(b.setup_price)} de apertura y{" "}
          <strong className="text-lg">{money(b.monthly_price)} al mes</strong>, desde el{" "}
          {longDay(b.started_on)}.
          {b.paid_until && (
            <span className="block">
              Pagado hasta el {longDay(b.paid_until)}
              {b.days_left !== null &&
                (b.days_left >= 0
                  ? `, ${b.days_left === 1 ? "queda 1 día" : `quedan ${b.days_left} días`}`
                  : `, venció hace ${-b.days_left} días`)}
              .
            </span>
          )}
          {b.notes && <span className="block text-muted">{b.notes}</span>}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!none && <Button onClick={() => setOpen("payment")}>Anotar pago</Button>}
        <Button variant={none ? "primary" : "secondary"} onClick={() => setOpen("plan")}>
          {none ? "Acordar plan" : "Cambiar plan"}
        </Button>
      </div>
      {b.payments.length > 0 && (
        <ul className="divide-y divide-line">
          {b.payments.map((p) => (
            <PaymentRow
              key={p.payment_id}
              p={p}
              onVoid={async () => {
                await client.post(
                  "/api/tenants/{tenant}/billing/payments/{payment}/void",
                  undefined,
                  { params: { ...params, payment: String(p.payment_id) } },
                );
                await done("Pago anulado");
              }}
            />
          ))}
        </ul>
      )}
      <Sheet
        open={!!open}
        title={open === "payment" ? "Anotar un pago" : "Plan del negocio"}
        onClose={() => setOpen(undefined)}
      >
        {open === "plan" && (
          <PlanForm
            value={b}
            isNew={none}
            onSave={async (body) => {
              await client.put("/api/tenants/{tenant}/billing", body, { params });
              await done("Plan guardado");
            }}
          />
        )}
        {open === "payment" && (
          <PaymentForm
            billing={b}
            onSave={async (body) => {
              await client.post("/api/tenants/{tenant}/billing/payments", body, { params });
              await done("Pago anotado");
            }}
          />
        )}
      </Sheet>
    </Panel>
  );
}

function PaymentRow({ p, onVoid }: { p: Payment; onVoid: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
      <span className={p.voided_at ? "text-muted line-through" : ""}>
        {p.concept === "setup" ? "Apertura" : "Mensualidad"}, {methods[p.method].toLowerCase()}
        <span className="block text-sm text-muted">
          {longDay(p.paid_at)}
          {p.covers_until && `, cubre hasta el ${longDay(p.covers_until)}`}
          {p.reference && `, ref. ${p.reference}`}
        </span>
      </span>
      <span className="flex items-center gap-2">
        <strong className="tabular-nums">{money(p.amount)}</strong>
        {p.voided_at ? (
          <Badge>Anulado</Badge>
        ) : (
          <DeleteButton busy={busy} onDelete={() => void run(onVoid)}>
            Anular
          </DeleteButton>
        )}
      </span>
      {error && <Notice tone="bad">{error}</Notice>}
    </li>
  );
}

function PlanForm({
  value,
  isNew,
  onSave,
}: {
  value: BillingData;
  isNew: boolean;
  onSave: (b: {
    setup_price: number;
    monthly_price: number;
    started_on: string;
    notes: string;
  }) => Promise<void>;
}) {
  const [setup, setSetup] = useState(isNew ? "" : String(value.setup_price));
  const [monthly, setMonthly] = useState(isNew ? "" : String(value.monthly_price));
  const [started, setStarted] = useState(isNew ? isoDay() : value.started_on);
  const [notes, setNotes] = useState(value.notes);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() =>
      onSave({
        setup_price: Number(setup),
        monthly_price: Number(monthly),
        started_on: started,
        notes: notes.trim(),
      }),
    );
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="Apertura ($)"
          type="number"
          min={0}
          step="0.01"
          required
          value={setup}
          onChange={(e) => setSetup(e.target.value)}
        />
        <TextField
          label="Al mes ($)"
          type="number"
          min={0}
          step="0.01"
          required
          value={monthly}
          onChange={(e) => setMonthly(e.target.value)}
        />
      </div>
      <TextField
        label="Empieza"
        type="date"
        required
        value={started}
        onChange={(e) => setStarted(e.target.value)}
      />
      <TextArea
        label="Notas (opcional)"
        rows={2}
        maxLength={500}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} className="justify-self-start">
        Guardar plan
      </Button>
    </form>
  );
}

function PaymentForm({
  billing,
  onSave,
}: {
  billing: BillingData;
  onSave: (b: {
    concept: PaymentConcept;
    amount: number;
    method: SubscriptionMethod;
    months?: number;
    reference?: string;
  }) => Promise<void>;
}) {
  const setupPaid = billing.payments.some((p) => p.concept === "setup" && !p.voided_at);
  const [concept, setConcept] = useState<PaymentConcept>(setupPaid ? "month" : "setup");
  const [months, setMonths] = useState("1");
  const [method, setMethod] = useState<SubscriptionMethod>("transfer");
  const [reference, setReference] = useState("");
  const due = (c: PaymentConcept, m: string) =>
    c === "setup" ? billing.setup_price : billing.monthly_price * (Number(m) || 1);
  const [amount, setAmount] = useState(String(due(setupPaid ? "month" : "setup", "1")));
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() =>
      onSave({
        concept,
        amount: Number(amount),
        method,
        reference: reference.trim(),
        ...(concept === "month" && { months: Number(months) }),
      }),
    );
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid grid-cols-2 gap-4">
        <SelectField
          label="Qué paga"
          value={concept}
          onChange={(e) => {
            const c = e.target.value as PaymentConcept;
            setConcept(c);
            setAmount(String(due(c, months)));
          }}
        >
          <option value="setup">Apertura</option>
          <option value="month">Mensualidad</option>
        </SelectField>
        {concept === "month" && (
          <TextField
            label="Cuántos meses"
            type="number"
            min={1}
            max={24}
            required
            value={months}
            onChange={(e) => {
              setMonths(e.target.value);
              setAmount(String(due("month", e.target.value)));
            }}
          />
        )}
        <TextField
          label="Valor ($)"
          type="number"
          min={0.01}
          step="0.01"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <SelectField
          label="Cómo pagó"
          value={method}
          onChange={(e) => setMethod(e.target.value as SubscriptionMethod)}
        >
          {Object.entries(methods).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </SelectField>
      </div>
      <TextField
        label="Referencia (opcional)"
        hint="Número de la transferencia o del recibo."
        maxLength={80}
        value={reference}
        onChange={(e) => setReference(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} className="justify-self-start">
        Anotar pago
      </Button>
    </form>
  );
}
