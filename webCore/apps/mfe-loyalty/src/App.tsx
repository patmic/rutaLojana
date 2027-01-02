import {
  money,
  type LoyaltyCard,
  type LoyaltyLevel,
  type LoyaltyProgram,
  type Reward,
} from "@localidad/api-sdk";
import {
  Button,
  cx,
  Empty,
  LoadError,
  Photo,
  Sheet,
  Skeleton,
  toast,
  useAsync,
  Words,
} from "@localidad/design-system";
import { MotionProvider } from "@localidad/motion-kit";
import {
  levelOf,
  longDate,
  useClient,
  useLive,
  useSession,
  type MfeProps,
} from "@localidad/site-kit";
import { ChevronDown, Gift, QrCode } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CodeSheet } from "./CodeSheet";
import { StampCard } from "./StampCard";
import "./styles.css";

export default function App({ session }: MfeProps) {
  const { customer, site } = useSession(session);
  const client = useClient(session, "mfe-loyalty");
  const program = useAsync(() => client.get("/api/loyalty/program"), [client]);
  const card = useAsync(
    () => (customer ? client.get("/api/loyalty/card") : Promise.resolve(null)),
    [client, customer?.access_token],
  );
  useLive(client, "/api/loyalty/stream", () => void card.reload(), !!customer);
  /** Qué se pide en la caja: sumar una estrella (null) o entregar un premio. */
  const [asking, setAsking] = useState<Reward | null>();

  const [showLevels, setShowLevels] = useState(false);

  // La estrella llega mientras el código sigue en pantalla: se cierra y se celebra.
  const last = useRef<number>(undefined);
  const balance = card.data?.balance;
  useEffect(() => {
    if (balance === undefined) return;
    const before = last.current;
    last.current = balance;
    if (before === undefined || before === balance) return;
    setAsking(undefined);
    if (balance > before) {
      const n = balance - before;
      toast(n === 1 ? "Ganaste 1 estrella" : `Ganaste ${n} estrellas`);
    } else {
      toast("Premio entregado, disfrútalo");
    }
  }, [balance]);

  // Llega desde la portada con "Mi código": se abre sin otro toque.
  const ready = !!program.data?.is_active;
  useEffect(() => {
    if (!session.codeAsked || !ready) return;
    session.codeAsked = false;
    if (customer) setAsking(null);
    else start();
  });
  const start = () =>
    void session
      .requireCustomer(`Entra para juntar estrellas en ${site.display_name}.`)
      .then((ok) => ok && setAsking(null));

  if (program.error && !program.data)
    return <LoadError error={program.error} retry={program.reload} />;
  if (!program.data || (customer && !card.data && !card.error))
    return (
      <div className="grid gap-4">
        <Skeleton className="h-64" />
        <Skeleton className="h-24" />
      </div>
    );
  const p = program.data;
  if (!p.is_active)
    return (
      <Empty title="Los premios vuelven pronto">Este negocio está preparando sus premios.</Empty>
    );

  return (
    <MotionProvider motion={site.theme.motion}>
      <div className="grid grid-cols-1 gap-10">
        <div className="grid gap-4">
          <StampCard
            icon={p.icon}
            balance={card.data?.balance ?? 0}
            goal={card.data?.goal ?? firstGoal(p)}
            message={message(p, card.data)}
            levels={p.levels}
            earned={customer ? card.data?.lifetime : undefined}
            onLevels={() => setShowLevels(true)}
          />
          {card.error && !card.data && <LoadError error={card.error} retry={card.reload} />}
          {customer ? (
            <Button className="press min-h-14 text-[1.1rem]" onClick={() => setAsking(null)}>
              <QrCode aria-hidden="true" className="size-6" /> Mostrar mi QR
            </Button>
          ) : (
            <Button className="press min-h-14 text-[1.1rem]" onClick={start}>
              Empezar mi tarjeta
            </Button>
          )}
          <p className="text-center text-muted">{howToEarn(p)}</p>
        </div>

        <Rewards rewards={p.rewards} balance={card.data?.balance} onRedeem={(r) => setAsking(r)} />
        {card.data && card.data.history.length > 0 && <History card={card.data} />}
      </div>
      <Sheet open={showLevels} title="Niveles" onClose={() => setShowLevels(false)}>
        <Levels levels={p.levels} earned={customer ? card.data?.lifetime : undefined} />
      </Sheet>
      <CodeSheet client={client} reward={asking} onClose={() => setAsking(undefined)} />
    </MotionProvider>
  );
}

/** Lo que da cada nivel, a un toque desde la tarjeta. */
function Levels({ levels, earned }: { levels: LoyaltyLevel[]; earned: number | undefined }) {
  const mine = earned === undefined ? -1 : levelOf(levels, earned).index;
  return (
    <>
      <ol className="divide-y divide-line">
        {levels.map((l, i) => (
          <li key={l.name} className="py-4">
            <p className="flex items-baseline justify-between gap-3">
              <strong className="font-heading text-2xl font-bold leading-tight">{l.name}</strong>
              <span className={cx(i === mine ? "font-semibold text-primary" : "text-muted")}>
                {i === mine ? "Tu nivel" : l.from === 0 ? "Al empezar" : `Desde ${stamps(l.from)}`}
              </span>
            </p>
            <p className="mt-1 text-lg leading-snug">{l.benefit}</p>
          </li>
        ))}
      </ol>
      <p className="pb-2 text-muted">Canjear un premio no te baja de nivel.</p>
    </>
  );
}

const firstGoal = (p: LoyaltyProgram) =>
  p.rewards.length ? Math.min(...p.rewards.map((r) => r.cost)) : null;

const stamps = (n: number) => (n === 1 ? "1 estrella" : `${n} estrellas`);

function howToEarn(p: LoyaltyProgram) {
  return p.earn_rule === "visit"
    ? "Ganas 1 estrella en cada visita. Muestra tu código al pagar."
    : `Ganas 1 estrella por cada ${money(p.amount_per_stamp ?? 1)} que consumes.`;
}

function message(p: LoyaltyProgram, card: LoyaltyCard | null | undefined) {
  const goal = card?.goal ?? firstGoal(p);
  const reward = card?.next_reward ?? p.rewards.find((r) => r.cost === goal)?.name;
  if (goal === null || !reward) return "Junta estrellas en cada visita";
  const missing = goal - (card?.balance ?? 0);
  if (missing <= 0) return `Ya ganaste: ${reward}`;
  return `${missing === 1 ? "Te falta 1 estrella" : `Te faltan ${missing} estrellas`} para ${reward}`;
}

function Rewards({
  rewards,
  balance,
  onRedeem,
}: {
  rewards: Reward[];
  balance: number | undefined;
  onRedeem: (r: Reward) => void;
}) {
  if (rewards.length === 0) return null;
  return (
    <section aria-labelledby="que-ganas">
      <h3 id="que-ganas" className="mb-2 text-[clamp(1.9rem,8.5vw,2.75rem)] leading-none">
        <Words>Lo que puedes ganar</Words>
      </h3>
      <ul className="divide-y divide-line">
        {[...rewards]
          .sort((a, b) => a.cost - b.cost)
          .map((r) => {
            const ready = balance !== undefined && balance >= r.cost;
            return (
              <li key={r.reward_id} className="flex items-center gap-4 py-4">
                {r.image_url ? (
                  <Photo
                    url={r.image_url}
                    sizes="5rem"
                    className="size-20 shrink-0 rounded-control object-cover"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className={cx(
                      "grid size-14 shrink-0 place-items-center rounded-full",
                      ready ? "bg-primary text-on-primary" : "bg-ink/8 text-muted",
                    )}
                  >
                    <Gift className="size-7" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-[1.25rem] leading-[1.1]">{r.name}</p>
                  {r.description && <p className="text-muted">{r.description}</p>}
                  {!ready && <p className="font-semibold">{stamps(r.cost)}</p>}
                </div>
                {ready && <Button onClick={() => onRedeem(r)}>Canjear</Button>}
              </li>
            );
          })}
      </ul>
    </section>
  );
}

const reasons = {
  order: "Por tu pedido",
  visit: "Por tu visita",
  redeem: "Canje",
  adjust: "Ajuste del negocio",
};

function History({ card }: { card: LoyaltyCard }) {
  return (
    <details className="group border-t border-line">
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between text-lg font-semibold [&::-webkit-details-marker]:hidden">
        Tus movimientos
        <ChevronDown
          aria-hidden="true"
          className="text-muted transition-transform duration-200 ease-ui group-open:rotate-180"
        />
      </summary>
      <ul className="divide-y divide-line">
        {card.history.slice(0, 10).map((m, i) => (
          <li key={i} className="flex items-baseline justify-between gap-4 py-3">
            <span>
              {m.reason === "redeem" && m.detail ? m.detail : reasons[m.reason]}
              <span className="block text-sm text-muted first-letter:uppercase">
                {longDate(m.created_at)}
              </span>
            </span>
            <strong className="tabular-nums">
              {m.delta > 0 ? "+" : "−"}
              {Math.abs(m.delta)}
            </strong>
          </li>
        ))}
      </ul>
    </details>
  );
}
