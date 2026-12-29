import {
  money,
  type ApiClient,
  type LoyaltyLevel,
  type LoyaltySettings,
  type Reward,
} from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Empty,
  LoadError,
  Notice,
  SelectField,
  Sheet,
  Skeleton,
  StampIcon,
  stampNames,
  Switch,
  Tabs,
  TextField,
  toast,
  useAction,
  useAsync,
  useReadOnly,
} from "@localidad/design-system";
import { CircleCheck, Plus, ScanQrCode } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import type { LiveProps } from "../Business";
import { MediaField } from "../media";
import { Scanner } from "../Scanner";
import { dateTime, DeleteButton, Panel, Title } from "../shared";

const stamps = (n: number) => (n === 1 ? "1 estrella" : `${n} estrellas`);

export function Loyalty({ client, ctx }: LiveProps) {
  const readOnly = useReadOnly();
  const [tab, setTab] = useState<"code" | "rules" | "members">(readOnly ? "members" : "code");
  const manager = ctx.user.role !== "tenant_staff";
  // Quien despacha solo lee el código al cobrar: sin más que ver, no hay pestañas.
  const onlyCode = ctx.user.job === "despacho";
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title>Premios</Title>
      {!onlyCode && (
        <Tabs
          label="Premios"
          value={tab}
          onChange={setTab}
          tabs={[
            ...(readOnly ? [] : ([{ key: "code", label: "Leer código" }] as const)),
            { key: "members", label: "Clientes" },
            ...(manager ? ([{ key: "rules", label: "Premios y reglas" }] as const) : []),
          ]}
        />
      )}
      {tab === "code" && <ReadCode client={client} />}
      {tab === "members" && <Members client={client} manager={manager} />}
      {tab === "rules" && <Rules client={client} />}
    </div>
  );
}

/** Lo que hace quien cobra: apunta la cámara al QR del cliente, o escribe su número. */
function ReadCode({ client }: { client: ApiClient }) {
  const [code, setCode] = useState("");
  const [amount, setAmount] = useState("");
  const [info, setInfo] = useState<Awaited<ReturnType<typeof read>>>();
  const [receipt, setReceipt] = useState<Awaited<ReturnType<typeof use>>>();
  const { busy, error, run, setError } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const params = { code };
  const read = (value = code) =>
    client.get("/api/loyalty/codes/{code}", { params: { code: value } });
  const use = () =>
    client.post(
      "/api/loyalty/codes/{code}/use",
      { amount: info!.needs_amount ? Number(amount) : null },
      { params },
    );
  const restart = () => {
    setCode("");
    setAmount("");
    setInfo(undefined);
    setReceipt(undefined);
    setError(undefined);
    setTimeout(() => input.current?.focus());
  };

  if (receipt)
    return (
      <Panel
        title={receipt.reward_name ? "Entrega el premio" : "Estrellas sumadas"}
        className="max-w-xl"
      >
        <div role="status" className="grid gap-3">
          <CircleCheck aria-hidden="true" className="size-14 text-primary" />
          <p className="text-xl">
            {receipt.reward_name ? (
              <>
                <strong>{receipt.reward_name}</strong> para {receipt.customer_name}.
              </>
            ) : (
              <>
                <strong>{receipt.customer_name}</strong> ganó {stamps(receipt.stamps)}.
              </>
            )}{" "}
            Ahora tiene {stamps(receipt.balance)}.
          </p>
          <Button className="justify-self-start" onClick={restart}>
            Leer otro código
          </Button>
        </div>
      </Panel>
    );

  return (
    <Panel
      title={info ? info.customer_name : "Código del cliente"}
      hint={
        info
          ? `Tiene ${stamps(info.balance)}`
          : "El cliente lo muestra en Premios, con “Mostrar mi QR”. Si la cámara falla, escribe sus 6 números."
      }
      className="max-w-xl"
    >
      {!info && scanning ? (
        <Scanner
          onClose={() => setScanning(false)}
          onCode={(value) => {
            setScanning(false);
            setCode(value);
            void run(async () => setInfo(await read(value)));
          }}
        />
      ) : !info ? (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => setInfo(await read()));
          }}
        >
          <Button
            className="min-h-16 text-lg"
            onClick={() => {
              setError(undefined);
              setScanning(true);
            }}
          >
            <ScanQrCode aria-hidden="true" className="size-7" /> Escanear QR
          </Button>
          <input
            ref={input}
            aria-label="Código de 6 números"
            inputMode="numeric"
            autoComplete="off"
            required
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ""));
              setError(undefined);
            }}
            className="min-h-20 w-full rounded-control border border-line bg-surface text-center text-5xl font-bold tracking-[0.25em] tabular-nums placeholder:text-ink/15"
          />
          {error && <Notice tone="bad">{error}</Notice>}
          <Button
            type="submit"
            variant="secondary"
            busy={busy}
            disabled={code.length !== 6}
            className="min-h-14"
          >
            Buscar
          </Button>
        </form>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => setReceipt(await use()));
          }}
        >
          {info.reward_name ? (
            <p className="text-xl">
              Quiere canjear <strong>{info.reward_name}</strong> por {stamps(info.cost ?? 0)}.
            </p>
          ) : info.already_earned ? (
            <Notice tone="warn">Hoy ya recibió su estrella por visita.</Notice>
          ) : info.needs_amount ? (
            <TextField
              label="¿Cuánto consumió?"
              hint="En dólares. Las estrellas se calculan solas."
              type="number"
              inputMode="decimal"
              min={0.01}
              step="0.01"
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          ) : (
            <p className="text-xl">Recibe 1 estrella por su visita.</p>
          )}
          {error && <Notice tone="bad">{error}</Notice>}
          <div className="flex flex-wrap gap-3">
            {(info.reward_name || !info.already_earned) && (
              <Button type="submit" busy={busy}>
                {info.reward_name ? "Entregar premio" : "Sumar estrellas"}
              </Button>
            )}
            <Button variant="ghost" onClick={restart}>
              Leer otro código
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}

function Members({ client, manager }: { client: ApiClient; manager: boolean }) {
  const list = useAsync(() => client.get("/api/loyalty/members"), [client]);
  const [adjusting, setAdjusting] = useState<string>();
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-40" />;
  if (list.data.length === 0)
    return (
      <Empty title="Aún nadie tiene tarjeta">
        Se crea sola cuando un cliente entra a Premios en tu página.
      </Empty>
    );
  const member = list.data.find((m) => m.customer_id === adjusting);
  return (
    <>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface px-4">
        {list.data.map((m) => (
          <li key={m.customer_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
            <span className="min-w-0 flex-1">
              <strong className="block truncate">{m.customer_name}</strong>
              <span className="text-sm text-muted">
                {m.last_movement
                  ? `Último movimiento: ${dateTime(m.last_movement)}`
                  : "Sin movimientos"}
              </span>
            </span>
            <span className="tabular-nums">
              <strong>{stamps(m.balance)}</strong>
              <span className="text-muted">, {m.lifetime} en total</span>
            </span>
            {manager && (
              <Button variant="secondary" size="sm" onClick={() => setAdjusting(m.customer_id)}>
                Corregir
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Sheet
        open={!!member}
        title={`Corregir las estrellas de ${member?.customer_name ?? ""}`}
        onClose={() => setAdjusting(undefined)}
      >
        {member && (
          <Adjust
            balance={member.balance}
            onSave={async (delta, detail) => {
              await client.post(
                "/api/loyalty/members/{customer}/adjust",
                { delta, detail },
                { params: { customer: member.customer_id } },
              );
              setAdjusting(undefined);
              toast("Estrellas corregidas");
              await list.reload();
            }}
          />
        )}
      </Sheet>
    </>
  );
}

function Adjust({
  balance,
  onSave,
}: {
  balance: number;
  onSave: (delta: number, detail: string) => Promise<void>;
}) {
  const [next, setNext] = useState(String(balance));
  const [detail, setDetail] = useState("");
  const { busy, error, run } = useAction();
  const delta = Number(next) - balance;
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => onSave(delta, detail.trim()));
      }}
    >
      <TextField
        label="Estrellas que debe tener"
        type="number"
        min={0}
        required
        value={next}
        onChange={(e) => setNext(e.target.value)}
      />
      <TextField
        label="Por qué"
        hint="Queda anotado en los movimientos del cliente."
        required
        maxLength={120}
        value={detail}
        onChange={(e) => setDetail(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <Button type="submit" busy={busy} disabled={!delta} className="justify-self-start">
        Guardar
      </Button>
    </form>
  );
}

function Rules({ client }: { client: ApiClient }) {
  const loaded = useAsync(() => client.get("/api/loyalty/settings"), [client]);
  const [editing, setEditing] = useState<Reward | "new">();
  if (loaded.error && !loaded.data) return <LoadError error={loaded.error} retry={loaded.reload} />;
  if (!loaded.data) return <Skeleton className="h-60" />;
  const { rewards } = loaded.data;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel
        title="Premios"
        hint="Del más fácil al más difícil de ganar."
        actions={
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" className="size-4" /> Premio
          </Button>
        }
      >
        {rewards.length === 0 && (
          <Empty title="Elige tu primer premio">
            Funciona mejor uno pequeño y pronto: un café a las 5 estrellas.
          </Empty>
        )}
        <ul className="-my-1 divide-y divide-line">
          {[...rewards]
            .sort((a, b) => a.cost - b.cost)
            .map((r) => (
              <li key={r.reward_id}>
                <button
                  type="button"
                  onClick={() => setEditing(r)}
                  className="flex min-h-14 w-full items-center gap-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <strong className="block">{r.name}</strong>
                    {r.description && <span className="text-muted">{r.description}</span>}
                  </span>
                  {!r.is_active && <Badge>Apagado</Badge>}
                  <span className="shrink-0 tabular-nums">{stamps(r.cost)}</span>
                </button>
              </li>
            ))}
        </ul>
      </Panel>
      <RulesForm client={client} value={loaded.data} />
      <Sheet
        open={!!editing}
        title={editing === "new" ? "Nuevo premio" : "Editar premio"}
        onClose={() => setEditing(undefined)}
      >
        {editing && (
          <RewardForm
            client={client}
            item={editing === "new" ? undefined : editing}
            onDone={async () => {
              setEditing(undefined);
              await loaded.reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function RulesForm({ client, value }: { client: ApiClient; value: LoyaltySettings }) {
  const [f, setF] = useState(value);
  const { busy, error, run } = useAction();
  const readOnly = useReadOnly();
  const byAmount = f.earn_rule === "amount";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { is_active, earn_rule, icon, daily_limit, levels } = f;
      await client.put("/api/loyalty/settings", {
        is_active,
        earn_rule,
        icon,
        daily_limit,
        levels,
        amount_per_stamp: byAmount ? f.amount_per_stamp : null,
      });
      toast("Reglas guardadas");
    });
  };
  return (
    <Panel title="Cómo se ganan las estrellas">
      <form onSubmit={submit} className="grid gap-4">
        <Switch
          label="Programa encendido"
          checked={f.is_active}
          onChange={(is_active) => setF({ ...f, is_active })}
        />
        <SelectField
          label="Regla"
          value={f.earn_rule}
          onChange={(e) =>
            setF({
              ...f,
              earn_rule: e.target.value as LoyaltySettings["earn_rule"],
              amount_per_stamp: f.amount_per_stamp ?? 5,
            })
          }
        >
          <option value="visit">Una estrella por visita</option>
          <option value="amount">Una estrella por monto consumido</option>
        </SelectField>
        {byAmount && (
          <TextField
            label="Dólares por cada estrella"
            type="number"
            inputMode="decimal"
            min={0.5}
            step="0.01"
            required
            hint={`Quien consume ${money((f.amount_per_stamp ?? 5) * 3)} gana 3 estrellas.`}
            value={f.amount_per_stamp ?? ""}
            onChange={(e) => setF({ ...f, amount_per_stamp: Number(e.target.value) })}
          />
        )}
        <TextField
          label="Máximo de estrellas por día"
          hint="Protege tus premios de abusos."
          type="number"
          min={1}
          max={50}
          required
          value={f.daily_limit}
          onChange={(e) => setF({ ...f, daily_limit: Number(e.target.value) })}
        />
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Dibujo</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(stampNames) as (keyof typeof stampNames)[]).map((icon) => (
              <label
                key={icon}
                className="grid cursor-pointer justify-items-center gap-1 rounded-control border border-line px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-checked:[--stamp-detail:var(--rl-primary)] has-focus-visible:outline-3"
              >
                <input
                  type="radio"
                  name="icono"
                  disabled={readOnly}
                  className="sr-only"
                  checked={f.icon === icon}
                  onChange={() => setF({ ...f, icon })}
                />
                <StampIcon icon={icon} className="size-9" />
                {stampNames[icon]}
              </label>
            ))}
          </div>
        </fieldset>
        <Levels levels={f.levels} onChange={(levels) => setF({ ...f, levels })} />
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" busy={busy} className="justify-self-start">
          Guardar reglas
        </Button>
      </form>
    </Panel>
  );
}

const MAX_LEVELS = 4;

/** Niveles por estrellas ganadas en total. El primero siempre empieza en 0. */
function Levels({
  levels,
  onChange,
}: {
  levels: LoyaltyLevel[];
  onChange: (l: LoyaltyLevel[]) => void;
}) {
  const set = (i: number, change: Partial<LoyaltyLevel>) =>
    onChange(levels.map((l, j) => (j === i ? { ...l, ...change } : l)));
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-sm font-semibold">Niveles</legend>
      {levels.map((l, i) => (
        <div key={i} className="grid gap-3 rounded-control border border-line p-3 sm:grid-cols-2">
          <TextField
            label="Nombre"
            required
            maxLength={40}
            value={l.name}
            onChange={(e) => set(i, { name: e.target.value })}
          />
          <TextField
            label="Desde cuántas estrellas"
            type="number"
            min={i ? levels[i - 1]!.from + 1 : 0}
            max={i ? 1000 : 0}
            required
            disabled={i === 0}
            value={l.from}
            onChange={(e) => set(i, { from: Number(e.target.value) })}
          />
          <TextField
            label="Beneficio"
            fieldClass="sm:col-span-2"
            maxLength={160}
            value={l.benefit}
            onChange={(e) => set(i, { benefit: e.target.value })}
          />
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {levels.length < MAX_LEVELS && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              onChange([
                ...levels,
                { name: "", from: levels.length ? levels.at(-1)!.from + 20 : 0, benefit: "" },
              ])
            }
          >
            <Plus aria-hidden="true" className="size-4" /> Nivel
          </Button>
        )}
        {levels.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onChange(levels.slice(0, -1))}>
            Quitar el último
          </Button>
        )}
      </div>
    </fieldset>
  );
}

function RewardForm({
  client,
  item,
  onDone,
}: {
  client: ApiClient;
  item?: Reward;
  onDone: () => Promise<void>;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [cost, setCost] = useState(String(item?.cost ?? 5));
  const [image, setImage] = useState(item?.image_url ?? null);
  const [active, setActive] = useState(item?.is_active ?? true);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = {
      name: name.trim(),
      description: description.trim(),
      cost: Number(cost),
      image_url: image,
      is_active: active,
    };
    void run(async () => {
      if (item)
        await client.put("/api/loyalty/rewards/{id}", body, { params: { id: item.reward_id } });
      else await client.post("/api/loyalty/rewards", body);
      toast("Premio guardado");
      await onDone();
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Premio"
        placeholder="Café de cortesía"
        required
        maxLength={80}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <TextField
        label="Detalle (opcional)"
        maxLength={200}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <TextField
        label="Cuántas estrellas cuesta"
        type="number"
        min={1}
        max={100}
        required
        value={cost}
        onChange={(e) => setCost(e.target.value)}
      />
      <MediaField client={client} kind="photo" label="Foto" value={image} onChange={setImage} />
      <Switch label="Se puede canjear" checked={active} onChange={setActive} />
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex justify-between gap-3">
        <Button type="submit" busy={busy}>
          Guardar premio
        </Button>
        {item && (
          <DeleteButton
            busy={busy}
            onDelete={() =>
              void run(async () => {
                await client.delete("/api/loyalty/rewards/{id}", {
                  params: { id: item.reward_id },
                });
                await onDone();
              })
            }
          />
        )}
      </div>
    </form>
  );
}
