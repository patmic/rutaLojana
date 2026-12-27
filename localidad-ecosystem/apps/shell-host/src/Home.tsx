import { smallUrl } from "@localidad/api-sdk";
import { StampIcon, useAsync } from "@localidad/design-system";
import { levelOf, useClient, useLive, type SiteSession } from "@localidad/site-kit";
import { ChevronRight } from "lucide-react";
import { Hero } from "./Hero";
import { RemoteModule } from "./remotes";
import { Visit } from "./Visit";

/** Lo primero que se ve: el negocio, tus estrellas y una probada de lo que ofrece. */
export function Home({ session, menu }: { session: SiteSession; menu: string }) {
  return (
    <>
      <Hero session={session} menu={menu} />
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-12 px-4">
        <Stars session={session} />
        {session.has("promos") && (
          <RemoteModule moduleKey="promos" name="las promociones" session={session} quiet />
        )}
        <Taste session={session} menu={menu} />
      </div>
      <Visit session={session} />
    </>
  );
}

const stars = (n: number) => (n === 1 ? "1 estrella" : `${n} estrellas`);

/** El avance del cliente, montado sobre la portada. Toda la ficha abre sus premios. */
function Stars({ session }: { session: SiteSession }) {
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
  if (!on || (p && !p.is_active) || program.error) return <span className="h-0" />;

  const balance = card.data?.balance ?? 0;
  const goal =
    card.data?.goal ?? (p?.rewards.length ? Math.min(...p.rewards.map((r) => r.cost)) : 0);
  const reward = card.data?.next_reward ?? p?.rewards.find((r) => r.cost === goal)?.name;
  const missing = Math.max(0, goal - balance);
  const { level } = levelOf(p?.levels ?? [], card.data?.lifetime ?? 0);
  const share = goal ? Math.min(1, balance / goal) : 0;
  return (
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
  );
}

/** Las primeras fotos de la carta. */
function Taste({ session, menu }: { session: SiteSession; menu: string }) {
  const client = useClient(session, "shell-host");
  const on = session.has("catalog");
  const list = useAsync(
    () => (on ? client.get("/api/catalog/menu") : Promise.resolve([])),
    [client, on],
  );
  const items = (list.data ?? [])
    .flatMap((c) => c.products)
    .filter((p) => p.image_url)
    .slice(0, 6);
  if (items.length < 2) return null;
  return (
    <section aria-labelledby="probada" className="min-w-0">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 id="probada" className="text-3xl font-bold leading-tight">
          De la casa
        </h2>
        <a
          href="#carta"
          className="flex min-h-11 shrink-0 items-center gap-0.5 font-semibold text-primary"
        >
          {menu === "Carta" ? "Ver la carta" : "Ver todo"}
          <ChevronRight aria-hidden="true" className="size-5" />
        </a>
      </div>
      <ul className="-mx-4 flex snap-x gap-3.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {items.map((d) => (
          <li key={d.product_id} className="w-[62%] max-w-64 shrink-0 snap-start scroll-ml-4">
            <a
              href="#carta"
              className="group relative block overflow-hidden rounded-[1.4rem] bg-black text-white"
            >
              <img
                src={smallUrl(d.image_url)}
                alt=""
                loading="lazy"
                decoding="async"
                className="aspect-4/5 w-full object-cover transition-transform duration-500 ease-ui group-hover:scale-[1.03]"
              />
              <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 to-transparent px-4 pb-4 pt-14 font-heading text-xl font-bold leading-tight">
                {d.name}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
