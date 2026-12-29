import { StampIcon, useAsync } from "@localidad/design-system";
import { useClient, useLive, type SiteSession } from "@localidad/site-kit";
import { ChevronRight } from "lucide-react";

/** El avance del cliente en una línea de la portada. Abre sus premios. */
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
  const share = goal ? Math.min(1, balance / goal) : 0;
  return (
    <a
      href={session.appUrl("premios") ?? "#premios"}
      className="press grid min-h-13 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 border-y border-current/25 py-1.5"
    >
      <span className="flex items-center gap-1 font-heading text-[1.6rem] leading-none tabular-nums">
        {balance}
        <StampIcon icon="estrella" className="size-5 text-[#f0b400]" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[0.95rem] font-semibold leading-tight">
          {!p || !reward
            ? "Junta estrellas y gana premios"
            : missing === 0
              ? `Ya ganaste: ${reward}`
              : `${missing === 1 ? "Falta" : "Faltan"} ${missing}: ${reward}`}
        </span>
        <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-current/20">
          <span
            className="block h-full origin-left rounded-full bg-[#f0b400] transition-transform duration-1000 ease-ui"
            style={{ transform: `scaleX(${Math.max(share, 0.02)})` }}
          />
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 opacity-70" />
    </a>
  );
}
