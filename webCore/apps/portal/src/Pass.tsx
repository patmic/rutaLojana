import type { NetworkCard, SiteSummary } from "@localidad/api-sdk";
import { Button, cx, Sheet } from "@localidad/design-system";
import { LiveCode, read, write, type Account } from "@localidad/site-kit";
import { ChevronRight, QrCode, Star, UserRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** Cada cuánto se mira si ya llegó la estrella, con el QR en pantalla. */
const WATCH_MS = 3000;

/**
 * El QR del cliente, el mismo en toda la ruta. Se abre desde la esquina de arriba en
 * cualquier pantalla, y encima de lo que se esté viendo.
 */
export function PassSheet({
  account,
  sites,
  open,
  onClose,
}: {
  account: Account;
  sites: SiteSummary[];
  open: boolean;
  onClose: () => void;
}) {
  const { customer } = account;
  return (
    <Sheet open={open} title="Tu QR" onClose={onClose}>
      {customer ? (
        <Pass key={customer.access_token} account={account} sites={sites} />
      ) : (
        <div className="grid gap-4 pb-1">
          <p className="text-pretty text-[1.1rem] leading-snug">
            Entra una vez y tu QR queda listo. Lo muestras al llegar o al pagar, y en cada negocio
            sumas estrellas.
          </p>
          <Button
            className="press min-h-14 text-[1.1rem]"
            onClick={() => void account.requireCustomer("Entra para tener tu QR.")}
          >
            Entrar
          </Button>
        </div>
      )}
      <a
        href="#/yo"
        // Reemplaza al QR en el historial: volver de la cuenta no lo abre otra vez.
        onClick={(e) => {
          e.preventDefault();
          location.replace("#/yo");
        }}
        className="mt-4 flex min-h-14 items-center gap-3 border-t border-line pt-2 font-semibold"
      >
        <UserRound aria-hidden="true" className="size-6" />
        <span className="min-w-0 flex-1 truncate">{customer ? customer.name : "Tu cuenta"}</span>
        <span className="font-normal text-muted">{customer ? "Mi cuenta" : "Más opciones"}</span>
        <ChevronRight aria-hidden="true" className="size-5 text-muted" />
      </a>
    </Sheet>
  );
}

function Pass({ account, sites }: { account: Account; sites: SiteSummary[] }) {
  const client = useMemo(() => account.networkClient(), [account]);
  const request = useCallback(() => client.post("/api/me/loyalty/code", undefined), [client]);
  const [won, setWon] = useState<{ card: NetworkCard; stars: number }>();

  // La estrella llega mientras el QR sigue a la vista: se dice dónde y cuántas van.
  const before = useRef<Map<string, number>>(undefined);
  useEffect(() => {
    if (won) return;
    let live = true;
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      const cards = await client.get("/api/me/loyalty").catch(() => null);
      if (!live || !cards) return;
      const old = before.current;
      before.current = new Map(cards.map((c) => [c.tenant_id, c.balance]));
      const card = old && cards.find((c) => c.balance > (old.get(c.tenant_id) ?? 0));
      if (card) setWon({ card, stars: card.balance - (old.get(card.tenant_id) ?? 0) });
    };
    void look();
    const timer = setInterval(() => void look(), WATCH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [client, won]);

  if (!won)
    return (
      <LiveCode
        request={request}
        renew
        hint="Muéstralo al llegar o al pagar. Con este mismo QR ven tu reserva, tu pedido y tus cupones, en cualquier negocio de la ruta."
      />
    );
  const { card, stars } = won;
  const site = sites.find((s) => s.tenant_id === card.tenant_id);
  return (
    <div role="status" className="grid justify-items-center gap-3 py-6 text-center">
      <span className="pass-won grid size-28 place-items-center rounded-full bg-[#f6c465] text-[#17203a]">
        <Star aria-hidden="true" className="size-14 fill-current" />
      </span>
      <p className="font-heading text-[1.9rem] leading-[1.02]">
        {stars === 1 ? "Ganaste 1 estrella" : `Ganaste ${stars} estrellas`}
      </p>
      <p className="max-w-xs text-pretty text-[1.05rem] leading-snug">
        {site && `${site.display_name}. `}Llevas {card.balance}
        {card.goal ? ` de ${card.goal}` : ""}
        {card.next_reward ? ` para ${card.next_reward}.` : "."}
      </p>
      <Button variant="secondary" onClick={() => setWon(undefined)}>
        Mostrar mi QR otra vez
      </Button>
    </div>
  );
}

/** La esquina de arriba en el celular: la persona y, con ella, su QR. */
export function PassDoor({ name }: { name?: string }) {
  return (
    <a
      href="#/qr"
      data-pass-door
      aria-label={name ? `Tu QR y tu cuenta, ${name}` : "Tu QR y tu cuenta"}
      className="press pointer-events-auto relative grid size-11 place-items-center"
    >
      <span
        className={cx(
          "grid size-9.5 place-items-center rounded-full font-heading text-lg",
          name ? "bg-primary text-on-primary" : "bg-surface text-ink shadow-float",
        )}
      >
        {name ? name[0]!.toUpperCase() : <UserRound aria-hidden="true" className="size-5.5" />}
      </span>
      <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-[0.4rem] bg-surface text-ink shadow-float">
        <QrCode aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
      </span>
    </a>
  );
}

const SEEN_KEY = "rl:guia-qr";

/**
 * La primera vez señala dónde está el QR, con una muestra en movimiento. Se puede
 * volver a ver desde la cuenta.
 */
export function PassGuide({ ready }: { ready: boolean }) {
  const [spot, setSpot] = useState<DOMRect>();
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ready || read<boolean>(SEEN_KEY)) return;
    // Espera a que se levante el telón y el mapa esté quieto.
    const timer = setInterval(() => {
      // A quien ya va por la ruta no se le tapa el mapa: se la ve en otra visita.
      if (document.querySelector("#entrada, dialog[open], [data-guiding]")) return;
      const door = [...document.querySelectorAll("[data-pass-door]")].find(
        (d) => d.getBoundingClientRect().width > 0,
      );
      if (!door) return;
      clearInterval(timer);
      setSpot(door.getBoundingClientRect());
    }, 900);
    return () => clearInterval(timer);
  }, [ready]);

  const close = useCallback(() => {
    write(SEEN_KEY, true);
    setSpot(undefined);
  }, []);
  useEffect(() => {
    if (!spot) return;
    card.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", onKey);
    // Si la pantalla cambia de tamaño, el foco de luz ya no apunta a su sitio.
    addEventListener("resize", close);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("resize", close);
    };
  }, [spot, close]);

  if (!spot || !ready) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guia-qr"
      className="fixed inset-0 z-50 overflow-clip transition-opacity duration-300 starting:opacity-0"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <span
        aria-hidden="true"
        className="pass-spot pointer-events-none absolute rounded-full"
        style={{
          left: spot.left - 6,
          top: spot.top - 6,
          width: spot.width + 12,
          height: spot.height + 12,
        }}
      />
      <div
        ref={card}
        tabIndex={-1}
        className="absolute right-3 grid w-[min(21rem,calc(100vw-1.5rem))] justify-items-center gap-3 rounded-[1.6rem] bg-surface p-5 text-center text-ink shadow-float outline-none transition-[translate] duration-500 ease-ui motion-reduce:transition-none starting:-translate-y-4 lg:right-4"
        style={{ top: spot.bottom + 18 }}
      >
        <Demo />
        <h2 id="guia-qr" className="text-[1.6rem] leading-[1.02]">
          Tu QR está en esta esquina
        </h2>
        <p className="text-pretty leading-snug text-muted">
          Tócala al llegar o al pagar. Quien te atiende lo lee y sumas estrellas. Dentro de cada
          negocio está en el mismo lugar.
        </p>
        <div className="mt-1 flex w-full gap-2.5">
          <Button variant="secondary" className="flex-1" onClick={close}>
            Entendido
          </Button>
          <a
            href="#/qr"
            onClick={close}
            className="press flex min-h-12 flex-1 items-center justify-center whitespace-nowrap rounded-control bg-primary px-3 font-semibold text-on-primary"
          >
            Ver mi QR
          </a>
        </div>
      </div>
    </div>
  );
}

/** Que la guía vuelva a salir en el mapa. */
export function replayGuide() {
  write(SEEN_KEY, null);
  location.hash = "#/mapa";
}

/** El celular de quien visita, la lectura de la caja y la estrella que llega. */
function Demo() {
  return (
    <div aria-hidden="true" className="pass-demo relative h-34 w-44">
      <div className="demo-phone absolute left-1/2 top-0 h-32 w-19 -translate-x-1/2 rounded-[0.95rem] border-[3px] border-[#17203a] bg-white p-2 text-[#17203a]">
        <span className="demo-face absolute right-1.5 top-1.5 size-3.5 rounded-full bg-[#17203a]" />
        <span className="demo-tap absolute right-0 top-0 size-6.5 rounded-full bg-[#e2492a]/45" />
        <QrCode className="demo-qr absolute inset-x-2 top-8 h-auto w-[calc(100%-1rem)]" />
        <span className="demo-scan absolute inset-x-1 top-8 h-0.5 rounded-full bg-[#e2492a]" />
      </div>
      <Star className="demo-star absolute right-3 top-9 size-10 fill-[#f6c465] text-[#f6c465]" />
    </div>
  );
}
