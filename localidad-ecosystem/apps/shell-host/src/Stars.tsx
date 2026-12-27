import { StampIcon, useAsync } from "@localidad/design-system";
import { levelOf, useClient, useLive, type SiteSession } from "@localidad/site-kit";
import { ChevronRight } from "lucide-react";

const stars = (n: number) => (n === 1 ? "1 estrella" : `${n} estrellas`);

/** El avance del cliente, montado sobre la portada. Toda la ficha abre sus premios. */
export function Stars({ session }: { session: SiteSession }) {
  const { customer } = session;
  const client = useClient(session, "shell-host");
  const on = session.has("loyalty");
  const program = useAsync(
    () => (on ? client.get("/api/loyalty/program") : Promise.resolve(null)),
    [client, on],
  );
  const card = useAsync(
    () => (on && customer ? client.get("/api/loyalty/card") : Promise.resolve(null)),
    [client, on, customer?.access_token],
  );
  useLive(client, "/api/loyalty/stream", () => void card.reload(), on && !!customer);
  const p = program.data;
  if (!on || (p && !p.is_active) || program.error) return null;

  const balance = card.data?.balance ?? 0;
  const goal =
    card.data?.goal ?? (p?.rewards.length ? Math.min(...p.rewards.map((r) => r.cost)) : 0);
  const reward = card.data?.next_reward ?? p?.rewards.find((r) => r.cost === goal)?.name;
  const missing = Math.max(0, goal - balance);
  const { level } = levelOf(p?.levels ?? [], card.data?.lifetime ?? 0);
  const share = goal ? Math.min(1, balance / goal) : 0;
  return (
    <div className="mx-auto max-w-7xl px-4">
      <a
        href={session.appUrl("premios") ?? "#premios"}
        className="relative z-10 -mt-10 flex min-h-28 w-full lg:max-w-xl items-center gap-4 rounded-[1.6rem] bg-surface p-4 shadow-float transition-transform duration-200 ease-ui active:scale-[0.985]"
      >
        <span className="relative grid size-20 shrink-0 place-items-center text-primary">
          <svg viewBox="0 0 80 80" aria-hidden="true" className="absolute inset-0 -rotate-90">
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="none"
              stroke="currentColor"
              strokeOpacity=".14"
              strokeWidth="5"
            />
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="none"
              pathLength={100}
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${share * 100} 100`}
              opacity={share ? 1 : 0}
              className="transition-[stroke-dasharray] duration-700 ease-ui"
            />
          </svg>
          <span className="grid justify-items-center font-heading text-3xl font-bold leading-none tabular-nums">
            {balance}
            <StampIcon icon="estrella" className="mt-0.5 size-4.5 text-[#f0b400]" />
          </span>
        </span>
        <span className="min-w-0 flex-1 leading-snug">
          <strong className="block font-heading text-xl font-bold leading-tight">
            {customer ? `Hola, ${customer.name.split(" ")[0]}` : "Gana en cada visita"}
          </strong>
          <span className="line-clamp-2">
            {!p || !reward
              ? "Junta estrellas y cámbialas por premios"
              : missing === 0
                ? `Ya ganaste: ${reward}`
                : `${missing === 1 ? "Te falta" : "Te faltan"} ${stars(missing)} para ${reward}`}
          </span>
          {customer && level && <span className="text-sm text-muted">Nivel {level.name}</span>}
        </span>
        <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-muted" />
      </a>
    </div>
  );
}
