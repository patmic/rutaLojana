import { money, openState, type ApiClient, type OrderMode } from "@localidad/api-sdk";
import {
  Button,
  ChoiceGroup,
  Notice,
  Stepper,
  TextArea,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import type { CartLine, SiteSession } from "@localidad/site-kit";
import { Armchair, ChevronRight, ShoppingBag, Utensils } from "lucide-react";
import { useState } from "react";
import { TableSheet, useTables } from "./TableSheet";

export function Cart({
  session,
  client,
  onSent,
}: {
  session: SiteSession;
  client: ApiClient;
  onSent: () => Promise<void>;
}) {
  const { cart, total, table, site } = session;
  const settings = useAsync(() => client.get("/api/orders/settings"), [client]);
  const [choice, setChoice] = useState<OrderMode>();
  const [typedTable, setTypedTable] = useState("");
  const [picking, setPicking] = useState(false);
  const [notes, setNotes] = useState("");
  const { busy, error, run } = useAction();

  const { dine_in = true, pickup = true, prep_minutes } = settings.data ?? {};
  // Con el QR de la mesa ya se sabe: está sentado en el local.
  const mode: OrderMode | undefined =
    choice ??
    (table && dine_in
      ? "dine_in"
      : dine_in !== pickup
        ? dine_in
          ? "dine_in"
          : "pickup"
        : undefined);
  const tables = useTables(session, client);
  const reserved = tables.data?.reserved(table);
  const pickTable = () => {
    void tables.reload();
    setPicking(true);
  };
  const setTable = (label: string | null) => {
    // Quien llegó por el QR y quita su mesa sigue sirviéndose en el local.
    setChoice("dine_in");
    session.chooseTable(label);
    setPicking(false);
  };
  const chooseMode = (next: OrderMode) => {
    setChoice(next);
    if (next === "dine_in" && !table && tables.data) pickTable();
  };
  const state = openState(site.opening_hours);

  const send = async () => {
    const app = session.appUrl("pedido");
    if (app) return location.assign(app);
    if (!mode) return;
    if (!(await session.requireCustomer("Entra para enviar tu pedido."))) return;
    await run(async () => {
      const order = await client.post("/api/orders", {
        notes: notes.trim(),
        mode,
        table_label: mode === "dine_in" ? table || typedTable.trim() || null : null,
        items: session.cart.map(({ product_id, quantity, options, note }) => ({
          product_id,
          quantity,
          options: options.map(({ group, choice }) => ({ group, choice })),
          note,
        })),
      });
      session.clearCart();
      setNotes("");
      toast(`Pedido ${order.order_number} enviado`);
      await onSent();
      scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <ul className="divide-y divide-line border-y border-line">
        {cart.map((l) => (
          <Line key={l.key} line={l} onChange={(n) => session.setLine(l.key, n)} />
        ))}
      </ul>

      {(dine_in || pickup) && (
        <div>
          <h3 className="mb-2 text-lg font-bold">¿Cómo lo quieres?</h3>
          <ChoiceGroup<OrderMode>
            label="Cómo quieres tu pedido"
            columns={dine_in && pickup ? 2 : 1}
            value={mode}
            onChange={chooseMode}
            options={[
              ...(dine_in
                ? [
                    {
                      key: "dine_in" as const,
                      label: "Servirme aquí",
                      icon: <Utensils aria-hidden="true" className="size-6 shrink-0" />,
                    },
                  ]
                : []),
              ...(pickup
                ? [
                    {
                      key: "pickup" as const,
                      label: "Pasar a retirar",
                      icon: <ShoppingBag aria-hidden="true" className="size-6 shrink-0" />,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}
      {mode === "dine_in" &&
        (table ? (
          <div className="grid gap-3">
            <TableRow
              title={table}
              text="Te servimos aquí"
              action="Cambiar"
              onClick={() => (tables.data ? pickTable() : setTable(null))}
            />
            {reserved && (
              <Notice tone="warn">
                {table} está reservada para este momento. Si la reserva no es tuya, elige otra.
              </Notice>
            )}
          </div>
        ) : tables.data ? (
          <TableRow
            title="¿En qué mesa estás?"
            text="Elígela aquí. Si todavía no te sientas, pide igual."
            onClick={pickTable}
          />
        ) : tables.loading ? null : (
          <TextField
            label="Número de mesa"
            hint="Si todavía no te sientas, déjalo vacío."
            maxLength={20}
            value={typedTable}
            onChange={(e) => setTypedTable(e.target.value)}
          />
        ))}
      {tables.data && (
        <TableSheet
          open={picking}
          tables={tables.data}
          current={table}
          onClose={() => setPicking(false)}
          onPick={setTable}
        />
      )}
      <TextArea
        label="Nota para el negocio (opcional)"
        rows={2}
        maxLength={500}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      <div className="grid gap-3">
        <p className="flex items-baseline justify-between text-2xl font-bold">
          <span>Total</span>
          <span className="tabular-nums">{money(total, cart[0]?.currency)}</span>
        </p>
        {state && !state.open && (
          <Notice tone="warn">Ahora está cerrado. {state.text}, y ahí verán tu pedido.</Notice>
        )}
        {error && <Notice tone="bad">{error}</Notice>}
        <Button
          busy={busy}
          disabled={!mode}
          className="min-h-16 text-lg"
          onClick={() => void send()}
        >
          {mode ? "Enviar mi pedido" : "Elige cómo lo quieres"}
        </Button>
        <p className="text-center text-muted">
          Pagas en el local, con QR o en efectivo.
          {prep_minutes ? ` Suele estar listo en ${prep_minutes} minutos.` : ""}
        </p>
      </div>
    </div>
  );
}

function Line({ line: l, onChange }: { line: CartLine; onChange: (n: number) => void }) {
  return (
    <li className="flex items-center justify-between gap-3 py-4">
      <div className="min-w-0">
        <p className="text-lg font-bold leading-snug">{l.name}</p>
        {l.options.length > 0 && (
          <p className="text-muted">{l.options.map((o) => o.choice).join(", ")}</p>
        )}
        {l.note && <p className="text-muted">“{l.note}”</p>}
        <p className="tabular-nums">{money(l.price * l.quantity, l.currency)}</p>
      </div>
      <div className="shrink-0">
        <Stepper
          label={`Cantidad de ${l.name}`}
          value={l.quantity}
          min={0}
          max={99}
          onChange={onChange}
        />
      </div>
    </li>
  );
}

function TableRow({
  title,
  text,
  action,
  onClick,
}: {
  title: string;
  text: string;
  action?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-3 rounded-control border border-line bg-surface px-4 py-3 text-left transition-transform duration-150 ease-ui active:scale-[0.98]"
    >
      <Armchair aria-hidden="true" className="size-6 shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold leading-tight">{title}</span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
      {action ? (
        <span className="shrink-0 font-semibold">{action}</span>
      ) : (
        <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-muted" />
      )}
    </button>
  );
}
