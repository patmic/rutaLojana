import { memo, type CSSProperties, type ReactNode, type Ref } from "react";
import type { LngLat } from "./line";
import type { MapTone } from "./style";

export interface MapPin {
  id: string;
  longitude: number;
  latitude: number;
  label: string;
  color: string;
  icon: ReactNode;
  /** Icono de su ruta, que es el marcador, y si la persona ya visitó el lugar. */
  badge?: { icon: ReactNode; visited: boolean };
  /** Parada de la ruta. Sin número se muestra el ícono. */
  number?: number;
  /** Cerrado ahora o fuera del filtro: se ve más tenue. */
  dim?: boolean;
  featured?: boolean;
}

export interface MapRoute {
  id: string;
  points: LngLat[];
  /** legs[i] es el camino desde la parada anterior. El primero está vacío. */
  legs: LngLat[][];
  /** El camino por las calles no se conoce: une las paradas con puntos. */
  direct?: boolean;
}

/** Hacia dónde se guía a la persona. Mientras exista, la cámara la sigue. */
export interface MapGuide {
  me: LngLat;
  /** Hacia dónde se mueve, en grados desde el norte. */
  heading?: number;
  /** Lo que falta hasta la parada. Vacío mientras se busca. */
  line: LngLat[];
}

export interface MapHandle {
  /** Entre las paradas a y b, una parte f del camino (0 = en a). */
  walk(a: number, b: number, f: number): void;
  /** Toda la ruta a la vista. Si ya se ve toda, regresa a donde estaba. */
  overview(): void;
  /** Muestra dónde está la persona y la sigue. Con guía, vuelve a centrarla. */
  locate(): void;
}

/** Espacio que tapan los paneles que flotan sobre el mapa. */
export type Padding = { top: number; bottom: number; left: number; right: number };

export interface MapProps {
  ref?: Ref<MapHandle>;
  pins: MapPin[];
  /** Ruta dibujada. Sin ella se ven todos los negocios. */
  route?: MapRoute;
  guide?: MapGuide;
  selected?: string;
  onSelect: (id: string) => void;
  tone: MapTone;
  padding: Padding;
  /** Elegir un punto lo marca, sin mover la cámara, y los nombres se ven siempre. */
  still?: boolean;
  /** Ya se le puede pedir que camine. */
  onReady?: () => void;
  /** Se empezó o se dejó de ver la ruta completa. */
  onOverview?: (on: boolean) => void;
  /** No se pudo saber dónde está la persona, o está fuera de lo que muestra el mapa. */
  onLocateError?: (why: "unknown" | "away") => void;
}

/** Tinta con más contraste sobre el color del negocio, según WCAG. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.2 ? "#131f36" : "#ffffff";
}

/** Las mismas paradas en el mismo orden, aunque el camino entre ellas sea otro. */
export const samePlaces = (a?: MapRoute, b?: MapRoute) =>
  !!a && !!b && a.points.join() === b.points.join();

export const lineOf = (route?: MapRoute) => route?.legs.flat() ?? [];

/** Un negocio en el mapa. Es el mismo en 2D y en 3D. */
export const Pin = memo(PinButton, (a, b) => a.pin === b.pin && a.selected === b.selected);
function PinButton({
  pin,
  selected,
  onSelect,
}: {
  pin: MapPin;
  selected: boolean;
  /** Debe llamar siempre a la última función: el punto no se redibuja por recibir otra. */
  onSelect: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className="rl-pin"
      data-number={pin.number !== undefined || undefined}
      data-route={!!pin.badge || undefined}
      data-selected={selected || undefined}
      data-dim={pin.dim || undefined}
      data-featured={pin.featured || undefined}
      style={{ "--pin": pin.color, "--pin-ink": inkOn(pin.color) } as CSSProperties}
      aria-label={
        (pin.number ? `Parada ${pin.number}: ${pin.label}` : pin.label) +
        (pin.badge ? (pin.badge.visited ? ", visitado" : ", por visitar") : "")
      }
      aria-pressed={selected}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(pin.id);
      }}
    >
      <span className="rl-pin-drop" aria-hidden="true">
        {pin.number ?? pin.icon}
      </span>
      {pin.badge && (
        <span className="rl-pin-badge" aria-hidden="true">
          {pin.badge.icon}
        </span>
      )}
      <span className="rl-pin-name" aria-hidden="true">
        {pin.label}
      </span>
    </button>
  );
}
