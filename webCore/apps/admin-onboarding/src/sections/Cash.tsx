import { money, type ApiClient, type CashShift, type Takings } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  cx,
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
  type Tone,
} from "@localidad/design-system";
import { time, newKey } from "@localidad/site-kit";
import { ChevronDown, Download, Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { LiveProps } from "../Business";
import { csvDate, downloadCsv } from "../csv";
import { sum } from "../floor";
import { PlaceField, usePlaceFilter } from "../places";
import { cut, dateTime, Panel, Title } from "../shared";

const amountOf = (text: string) => Number(text.replace(",", ".")) || 0;
const onlyMoney = (text: string) => text.replace(/[^\d.,]/g, "");

/** Cuánto falta o sobra, en palabras. */
const result = (s: CashShift): [string, Tone] => {
  const gap = sum([s.counted ?? 0, -(s.expected ?? 0)]);
  if (gap === 0) return ["Cuadra", "good"];
  return gap < 0 ? [`Faltan ${money(-gap)}`, "bad"] : [`Sobran ${money(gap)}`, "warn"];
};

/**
 * La caja del día. El equipo la cuenta sin ver cuánto debería haber; la gerencia ve lo
 * esperado y la diferencia.
 */
export function Cash({ client, tenant, ctx, orders }: LiveProps) {
  const manager = ctx.user.role !== "tenant_staff";
  const filter = usePlaceFilter(tenant, ctx.user);
  const [place, setPlace] = useState(filter.current);
  const [tab, setTab] = useState<"now" | "past">("now");
  const [sheet, setSheet] = useState<"in" | "out" | "close">();
  const [closed, setClosed] = useState<CashShift>();
  const state = useAsync(
    () => client.get("/api/orders/cash", { query: place ? { location: place } : {} }),
    [client, place],
  );
  // Un cobro cambia lo que debería haber.
  const { reload } = state;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else void reload();
  }, [reload, orders.data]);
  const shift = state.data?.shift;
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title>Caja</Title>
      {manager && (
        <Tabs
          label="Caja"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "now", label: "Ahora" },
            { key: "past", label: "Cierres" },
          ]}
        />
      )}
      {tab === "past" ? (
        <History client={client} />
      ) : (
        <>
          <div className="max-w-sm">
            <PlaceField
              places={filter.places}
              value={place}
              onChange={(id) => {
                setPlace(id);
                setClosed(undefined);
              }}
            />
          </div>
          {closed && <Closed shift={closed} manager={manager} />}
          {state.error && !state.data ? (
            <LoadError error={state.error} retry={state.reload} />
          ) : !state.data ? (
            <Skeleton className="h-60" />
          ) : !shift ? (
            <Open
              client={client}
              place={place}
              onDone={async () => {
                setClosed(undefined);
                await state.reload();
              }}
            />
          ) : (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <Panel
                title="Caja abierta"
                hint={`Desde el ${dateTime(shift.opened_at)}, por ${shift.opened_by}`}
              >
                <dl className="grid gap-2 text-lg">
                  <Line name="Empezó con" value={shift.opening} />
                  {shift.takings && <Line name="Ventas en efectivo" value={shift.takings.cash} />}
                  {shift.movements.map((m, i) => (
                    <Line
                      key={i}
                      name={m.reason}
                      note={`${time(m.at)}, ${m.actor}`}
                      value={m.kind === "in" ? m.amount : -m.amount}
                    />
                  ))}
                  {shift.expected !== null && (
                    <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3 font-bold">
                      <dt>Debería haber</dt>
                      <dd className="font-heading text-3xl tabular-nums">
                        {money(shift.expected)}
                      </dd>
                    </div>
                  )}
                </dl>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" className="px-3" onClick={() => setSheet("out")}>
                    <Minus aria-hidden="true" className="size-5" /> Sale dinero
                  </Button>
                  <Button variant="secondary" className="px-3" onClick={() => setSheet("in")}>
                    <Plus aria-hidden="true" className="size-5" /> Entra dinero
                  </Button>
                </div>
                <Button className="min-h-14 text-lg" onClick={() => setSheet("close")}>
                  Contar y cerrar
                </Button>
              </Panel>
              {shift.takings ? (
                <Panel title="Cobrado en este turno" hint="Por forma de pago">
                  <Ways takings={shift.takings} />
                </Panel>
              ) : (
                <Panel title="Cómo se usa">
                  <ol className="grid list-decimal gap-2 pl-5">
                    <li>Anota todo el efectivo que entra o sale sin ser una venta.</li>
                    <li>Al terminar, cuenta el dinero y escribe cuánto hay.</li>
                    <li>La gerencia recibe el cierre con tu nombre y la hora.</li>
                  </ol>
                </Panel>
              )}
            </div>
          )}
        </>
      )}
      <Sheet
        open={sheet === "in" || sheet === "out"}
        title={sheet === "in" ? "Entra dinero" : "Sale dinero"}
        onClose={() => setSheet(undefined)}
      >
        {(sheet === "in" || sheet === "out") && (
          <Movement
            kind={sheet}
            client={client}
            place={place}
            onDone={async () => {
              setSheet(undefined);
              await state.reload();
            }}
          />
        )}
      </Sheet>
      <Sheet
        open={sheet === "close"}
        title="¿Cuánto efectivo hay?"
        onClose={() => setSheet(undefined)}
      >
        {sheet === "close" && (
          <Close
            client={client}
            place={place}
            onDone={async (s) => {
              setSheet(undefined);
              setClosed(s);
              await state.reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function Line({
  name,
  note,
  value,
  strong,
}: {
  name: string;
  note?: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3", strong && "font-bold")}>
      <dt className="min-w-0 leading-tight [overflow-wrap:anywhere]">
        {name}
        {note && <span className="block text-sm text-muted">{note}</span>}
      </dt>
      <dd className="shrink-0 tabular-nums">
        {value < 0 && "−"}
        {money(Math.abs(value))}
      </dd>
    </div>
  );
}

export const wayNames: [keyof Pick<Takings, "cash" | "transfer" | "card" | "qr">, string][] = [
  ["cash", "Efectivo"],
  ["transfer", "Transferencia"],
  ["card", "Tarjeta"],
  ["qr", "QR"],
];

/** Lo cobrado por forma de pago, con su parte del total. */
export function Ways({ takings: t }: { takings: Takings }) {
  if (t.orders === 0) return <p className="text-muted">Todavía no hay cobros.</p>;
  return (
    <ul className="grid gap-3">
      {wayNames.map(([key, name]) => (
        <li key={key}>
          <span className="flex justify-between gap-3">
            <span>{name}</span>
            <strong className="tabular-nums">{money(t[key])}</strong>
          </span>
          <span
            aria-hidden="true"
            className="mt-1 block h-1.5 overflow-hidden rounded-full bg-ink/8"
          >
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${t.sales ? (t[key] / t.sales) * 100 : 0}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Open({
  client,
  place,
  onDone,
}: {
  client: ApiClient;
  place: string | null;
  onDone: () => Promise<void>;
}) {
  const [opening, setOpening] = useState("");
  const { busy, error, run } = useAction();
  return (
    <Panel
      title="La caja está cerrada"
      hint="Ábrela al empezar el día. Puedes cobrar aunque esté cerrada, pero no cuadrará al final."
      className="max-w-xl"
    >
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await client.post("/api/orders/cash/open", {
              opening: amountOf(opening),
              location_id: place,
            });
            toast("Caja abierta");
            await onDone();
          });
        }}
      >
        <TextField
          label="¿Con cuánto efectivo empiezas?"
          hint="Los billetes y monedas que dejas para dar vuelto."
          inputMode="decimal"
          autoComplete="off"
          required
          placeholder="20,00"
          value={opening}
          onChange={(e) => setOpening(onlyMoney(e.target.value))}
        />
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Abrir caja
        </Button>
      </form>
    </Panel>
  );
}

const usual = {
  out: ["Hielo", "Gas", "Compras del mercado", "Pago a proveedor", "Adelanto al equipo"],
  in: ["Monedas para vuelto", "Dinero del dueño"],
};

function Movement({
  kind,
  client,
  place,
  onDone,
}: {
  kind: "in" | "out";
  client: ApiClient;
  place: string | null;
  onDone: () => Promise<void>;
}) {
  const [key] = useState(() => newKey());
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await client
            .post("/api/orders/cash/movements", {
              request_key: key,
              kind,
              amount: amountOf(amount),
              reason: reason.trim(),
              location_id: place,
            })
            .catch((e: unknown) => {
              throw cut(e);
            });
          toast("Anotado");
          await onDone();
        });
      }}
    >
      <TextField
        label="Cuánto"
        inputMode="decimal"
        autoComplete="off"
        required
        value={amount}
        onChange={(e) => setAmount(onlyMoney(e.target.value))}
      />
      <TextField
        label="Para qué"
        required
        maxLength={120}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {usual[kind].map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setReason(r)}
            className="min-h-11 rounded-full border border-line bg-surface px-4 font-semibold transition-transform duration-150 ease-ui active:scale-95"
          >
            {r}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted">
        No se puede borrar. Si te equivocas, anota lo contrario y explica por qué.
      </p>
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} disabled={amountOf(amount) <= 0}>
        Anotar
      </Button>
    </form>
  );
}

const pieceValues = [100, 50, 20, 10, 5, 1, 0.5, 0.25, 0.1, 0.05, 0.01];

function Close({
  client,
  place,
  onDone,
}: {
  client: ApiClient;
  place: string | null;
  onDone: (s: CashShift) => Promise<void>;
}) {
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [helping, setHelping] = useState(false);
  const [pieces, setPieces] = useState<Record<string, string>>({});
  const { busy, error, run } = useAction();
  const count = (value: number, n: string) => {
    const next: Record<string, string> = { ...pieces, [value]: n.replace(/\D/g, "") };
    setPieces(next);
    const total = sum(pieceValues.map((v) => v * (Number(next[v]) || 0)));
    setCounted(String(total).replace(".", ","));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { shift } = await client.post("/api/orders/cash/close", {
        counted: amountOf(counted),
        note: note.trim(),
        location_id: place,
      });
      await onDone(shift!);
    });
  };
  return (
    <form className="grid gap-4" onSubmit={submit}>
      <TextField
        label="Efectivo contado"
        hint="Todo lo que hay en la caja, también lo que dejaste al abrir."
        inputMode="decimal"
        autoComplete="off"
        required
        className="text-3xl font-bold tabular-nums"
        value={counted}
        onChange={(e) => setCounted(onlyMoney(e.target.value))}
      />
      <Button
        variant="ghost"
        size="sm"
        className="-mt-2 justify-self-start"
        onClick={() => setHelping(!helping)}
      >
        {helping ? "Escribir el total" : "Contar por billetes y monedas"}
      </Button>
      {helping && (
        <div className="grid grid-cols-3 gap-3">
          {pieceValues.map((v) => (
            <TextField
              key={v}
              label={v >= 1 ? `De $${v}` : `De ${Math.round(v * 100)} ctvs.`}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              value={pieces[v] ?? ""}
              onChange={(e) => count(v, e.target.value)}
            />
          ))}
        </div>
      )}
      <TextField
        label="Nota (opcional)"
        maxLength={300}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} disabled={counted === ""}>
        Cerrar caja con {money(amountOf(counted))}
      </Button>
    </form>
  );
}

function Closed({ shift, manager }: { shift: CashShift; manager: boolean }) {
  const [text, tone] = result(shift);
  return (
    <Notice tone={manager ? tone : "good"}>
      <strong>Caja cerrada con {money(shift.counted ?? 0)}.</strong>{" "}
      {manager ? `${text}.` : "La gerencia ya puede ver el cierre."}
    </Notice>
  );
}

function History({ client }: { client: ApiClient }) {
  const list = useAsync(() => client.get("/api/orders/cash/history"), [client]);
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-60" />;
  if (list.data.length === 0)
    return (
      <Empty title="Aún no hay cierres">
        Cada caja que se cierra queda aquí, con su resultado.
      </Empty>
    );
  const rows = list.data;
  return (
    <div className="grid gap-3">
      <Button
        safe
        variant="secondary"
        className="justify-self-start"
        onClick={() =>
          downloadCsv("cierres de caja", [
            [
              "Abrió",
              "Cerró",
              "Local",
              "Responsable",
              "Inicial",
              "Efectivo",
              "Transferencia",
              "Tarjeta",
              "QR",
              "Esperado",
              "Contado",
              "Diferencia",
              "Nota",
            ],
            ...rows.map((s) => [
              csvDate(s.opened_at),
              csvDate(s.closed_at!),
              s.location_name,
              s.closed_by,
              s.opening,
              ...wayNames.map(([k]) => s.takings?.[k] ?? 0),
              s.expected ?? 0,
              s.counted ?? 0,
              sum([s.counted ?? 0, -(s.expected ?? 0)]),
              s.note,
            ]),
          ])
        }
      >
        <Download aria-hidden="true" className="size-5" /> Excel
      </Button>
      <ul className="grid gap-3">
        {rows.map((s) => {
          const [text, tone] = result(s);
          return (
            <li key={s.shift_id}>
              <details className="group rounded-card border border-line bg-surface">
                <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 leading-tight">
                    <strong className="block text-lg">{dateTime(s.closed_at!)}</strong>
                    <span className="text-muted">
                      {[s.location_name, s.closed_by].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <Badge tone={tone}>{text}</Badge>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-5 text-muted transition-transform group-open:rotate-180"
                  />
                </summary>
                <div className="grid grid-cols-1 gap-6 border-t border-line p-4 md:grid-cols-2 md:gap-10">
                  <dl className="grid content-start gap-2">
                    <Line name="Empezó con" value={s.opening} />
                    <Line name="Ventas en efectivo" value={s.takings?.cash ?? 0} />
                    {s.movements.map((m, i) => (
                      <Line
                        key={i}
                        name={m.reason}
                        note={`${time(m.at)}, ${m.actor}`}
                        value={m.kind === "in" ? m.amount : -m.amount}
                      />
                    ))}
                    <Line strong name="Debía haber" value={s.expected ?? 0} />
                    <Line strong name="Se contó" note={s.note} value={s.counted ?? 0} />
                  </dl>
                  {s.takings && <Ways takings={s.takings} />}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
