import { money, type LoyaltyCard, type LoyaltyProgram, type Reward } from "@localidad/api-sdk";
import {
  Button,
  cx,
  Empty,
  LoadError,
  Photo,
  Skeleton,
  toast,
  useAsync,
} from "@localidad/design-system";
import { MotionProvider } from "@localidad/motion-kit";
import { longDate, useClient, useLive, useSession, type MfeProps } from "@localidad/site-kit";
import { Gift } from "lucide-react";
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
  /** Qué se pide en la caja: sumar un sello (null) o entregar un premio. */
  const [asking, setAsking] = useState<Reward | null>();

  // El sello llega mientras el código sigue en pantalla: se cierra y se celebra.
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
      toast(n === 1 ? "Ganaste 1 sello" : `Ganaste ${n} sellos`);
    } else {
      toast("Premio entregado, disfrútalo");
    }
  }, [balance]);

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

  const start = () =>
    void session.requireCustomer(`Entra para juntar sellos en ${site.display_name}.`);

  return (
    <MotionProvider motion={site.theme.motion}>
      <div className="grid grid-cols-1 gap-10">
        <div className="grid gap-4">
          <StampCard
            name={site.display_name}
            icon={p.icon}
            balance={card.data?.balance ?? 0}
            goal={card.data?.goal ?? firstGoal(p)}
            message={message(p, card.data)}
          />
          {card.error && !card.data && <LoadError error={card.error} retry={card.reload} />}
          {customer ? (
            <Button className="min-h-16 text-lg" onClick={() => setAsking(null)}>
              Mostrar mi código
            </Button>
          ) : (
            <Button className="min-h-16 text-lg" onClick={start}>
              Empezar mi tarjeta
            </Button>
          )}
          <p className="text-center text-muted">{howToEarn(p)}</p>
        </div>

        <Rewards rewards={p.rewards} balance={card.data?.balance} onRedeem={(r) => setAsking(r)} />
        {card.data && card.data.history.length > 0 && <History card={card.data} />}
      </div>
      <CodeSheet client={client} reward={asking} onClose={() => setAsking(undefined)} />
    </MotionProvider>
  );
}

const firstGoal = (p: LoyaltyProgram) =>
  p.rewards.length ? Math.min(...p.rewards.map((r) => r.cost)) : null;

const stamps = (n: number) => (n === 1 ? "1 sello" : `${n} sellos`);

function howToEarn(p: LoyaltyProgram) {
  return p.earn_rule === "visit"
    ? "Ganas 1 sello en cada visita. Muestra tu código al pagar."
    : `Ganas 1 sello por cada ${money(p.amount_per_stamp ?? 1)} que consumes.`;
}

function message(p: LoyaltyProgram, card: LoyaltyCard | null | undefined) {
  const goal = card?.goal ?? firstGoal(p);
  const reward = card?.next_reward ?? p.rewards.find((r) => r.cost === goal)?.name;
  if (goal === null || !reward) return "Junta sellos en cada visita";
  const missing = goal - (card?.balance ?? 0);
  if (missing <= 0) return `Ya ganaste: ${reward}`;
  return `${missing === 1 ? "Te falta 1 sello" : `Te faltan ${missing} sellos`} para ${reward}`;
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
      <h3 id="que-ganas" className="mb-1 text-2xl font-bold">
        Lo que puedes ganar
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
                  <p className="text-lg font-bold leading-snug">{r.name}</p>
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
    <section aria-labelledby="movimientos">
      <h3 id="movimientos" className="mb-1 text-xl font-bold">
        Tus movimientos
      </h3>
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
    </section>
  );
}
