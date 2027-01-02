import { directionsUrl, openState, type MenuCategory } from "@localidad/api-sdk";
import { Button, cx, Notice, Sheet, Skeleton, toast, useAsync } from "@localidad/design-system";
import {
  atPlace,
  longDate,
  missingAt,
  time,
  useClient,
  type Place,
  type SiteSession,
} from "@localidad/site-kit";
import { Check, ChevronDown, Map as MapIcon, MapPin, Navigation } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { RemoteModule } from "./remotes";

// El mapa pesa: llega solo cuando alguien lo pide.
const PlaceMap = lazy(() => import("./PlaceMap"));

/** En qué local se está mirando. Va junto al nombre del negocio, siempre a la vista. */
export function PlaceButton({
  session,
  floating,
  className,
}: {
  session: SiteSession;
  /** Encima de la portada, sin barra detrás. */
  floating?: boolean;
  className?: string;
}) {
  const text = [session.place.name, session.table].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      aria-label={`Estás viendo ${text}. Cambiar de local`}
      onClick={() => session.ask("place")}
      className={cx(
        "press flex min-w-0 items-center gap-1.5 font-semibold",
        floating && "min-h-11 rounded-full bg-black/40 px-3.5 text-white",
        className,
      )}
    >
      <MapPin aria-hidden="true" className="size-4 shrink-0" />
      <span className="truncate">{text}</span>
      <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
    </button>
  );
}

/** Lo que se abre encima de la página: elegir el local, verlos en el mapa o reservar. */
export function SiteSheets({ session }: { session: SiteSession }) {
  const { asking } = session;
  const close = () => session.ask(null);
  return (
    <>
      <Sheet
        open={asking === "place" || asking === "map"}
        autosave
        title={session.manyPlaces ? "¿En qué local?" : "Dónde queda"}
        onClose={close}
      >
        {(asking === "place" || asking === "map") && <Places session={session} onClose={close} />}
      </Sheet>
      <Sheet open={asking === "booking"} title="Reserva para tu pedido" onClose={close} wide>
        {asking === "booking" && (
          <div className="pt-1">
            <RemoteModule
              moduleKey="reservations"
              name="las reservas"
              session={session}
              onReserved={(r) => {
                session.useReservation(r);
                close();
                toast(`Mesa para el ${longDate(r.reserved_for)}, ${time(r.reserved_for)}`);
              }}
            />
          </div>
        )}
      </Sheet>
    </>
  );
}

const distance = (m: number) =>
  m < 950
    ? `a ${Math.max(10, Math.round(m / 10) * 10)} m`
    : `a ${(m / 1000).toFixed(1).replace(".", ",")} km`;

function Places({ session, onClose }: { session: SiteSession; onClose: () => void }) {
  const client = useClient(session, "shell-host");
  // Solo con algo en el pedido: el menú de cada local dice qué de eso no tiene.
  const menus = useAsync(async () => {
    if (!session.items || !session.manyPlaces) return new Map<string | null, MenuCategory[]>();
    const each = session.places.map(
      async ({ id }) => [id, await client.get("/api/catalog/menu", atPlace(id))] as const,
    );
    return new Map(await Promise.all(each));
  }, [client]);
  const [at, setAt] = useState(session.location);
  const [away, setAway] = useState<Record<string, number>>({});
  const { places, asking } = session;
  const chosen = places.find((p) => p.id === at) ?? places[0]!;
  const located = places.some((p) => p.latitude !== null && p.longitude !== null);
  const done = () => {
    if (at !== session.location) {
      session.choosePlace(at);
      toast(`Ahora ves la carta de ${chosen.name}`);
    }
    onClose();
  };
  return (
    <div className="grid grid-cols-1 gap-4">
      {asking === "map" ? (
        <Suspense fallback={<Skeleton className="h-[42svh]" />}>
          <PlaceMap
            places={places}
            selected={at}
            color={session.site.theme.colors.primary}
            onSelect={setAt}
            onAway={setAway}
          />
        </Suspense>
      ) : (
        located && (
          <Button variant="secondary" onClick={() => session.ask("map")}>
            <MapIcon aria-hidden="true" className="size-5" /> Ver en el mapa
          </Button>
        )
      )}
      <ul className="grid gap-2.5">
        {places.map((p) => (
          <li key={p.id ?? ""}>
            <PlaceCard
              place={p}
              selected={p.id === at}
              alone={!session.manyPlaces}
              away={away[p.id ?? ""]}
              menu={menus.data?.get(p.id)}
              session={session}
              onSelect={() => setAt(p.id)}
            />
          </li>
        ))}
      </ul>
      <div className="sticky bottom-0 -mx-4 flex gap-2.5 bg-surface px-4 py-3">
        {chosen.latitude !== null && chosen.longitude !== null && (
          <a
            href={directionsUrl({ latitude: chosen.latitude, longitude: chosen.longitude })}
            target="_blank"
            rel="noreferrer"
            aria-label={`Cómo llegar a ${chosen.name}`}
            className="press grid size-14 shrink-0 place-items-center rounded-control border border-line"
          >
            <Navigation aria-hidden="true" className="size-6" />
          </a>
        )}
        <Button className="min-h-14 min-w-0 flex-1" onClick={done}>
          {!session.manyPlaces
            ? "Listo"
            : at === session.location
              ? `Seguir en ${chosen.name}`
              : `Cambiar a ${chosen.name}`}
        </Button>
      </div>
    </div>
  );
}

function PlaceCard({
  place,
  selected,
  alone,
  away,
  menu,
  session,
  onSelect,
}: {
  place: Place;
  selected: boolean;
  alone: boolean;
  away?: number;
  menu?: MenuCategory[];
  session: SiteSession;
  onSelect: () => void;
}) {
  const state = openState(place.opening_hours);
  const out = menu ? missingAt(menu, session.cart) : [];
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cx(
        "press grid w-full gap-2 rounded-card border-2 bg-surface p-4 text-left",
        selected ? "border-primary" : "border-line",
      )}
    >
      <span className="flex items-start gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold leading-tight">
            {alone ? session.site.display_name : place.name}
          </span>
          {place.address && <span className="block text-muted">{place.address}</span>}
          <span className="block text-muted">
            {[state?.text, away !== undefined && distance(away)].filter(Boolean).join(", ")}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={cx(
            "grid size-7 shrink-0 place-items-center rounded-full border-2",
            selected ? "border-primary bg-primary text-on-primary" : "border-line",
          )}
        >
          {selected && <Check className="size-4.5" strokeWidth={3} />}
        </span>
      </span>
      {out.length > 0 && (
        <Notice tone="warn">
          Aquí no hay de tu pedido: {[...new Set(out.map((l) => l.name))].join(", ")}
        </Notice>
      )}
    </button>
  );
}
