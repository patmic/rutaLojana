import type { Map as MapInstance, Marker } from "maplibre-gl";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { calm, createMap, maplibregl } from "./create";
import "./map.css";
import type { MapTone } from "./style";

export interface MapPin {
  id: string;
  longitude: number;
  latitude: number;
  label: string;
  color: string;
  icon: ReactNode;
  /** Cerrado ahora: se ve más tenue. */
  dim?: boolean;
  featured?: boolean;
}

interface Props {
  pins: MapPin[];
  selected?: string;
  onSelect: (id: string) => void;
  tone: MapTone;
  /** Espacio que tapan los paneles que flotan sobre el mapa. */
  padding: { top: number; bottom: number; left: number; right: number };
  /** El equipo no puede dibujar el mapa: la lista sigue funcionando. */
  onUnavailable?: () => void;
}

/** Tinta que se lee sobre el color del negocio. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r! * 299 + g! * 587 + b! * 114) / 1000 > 150 ? "#16201d" : "#ffffff";
}

/** Mapa de los negocios. La cámara vuela al que se elige. */
export function RouteMap({ pins, selected, onSelect, tone, padding, onUnavailable }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapInstance>(null);
  const gps = useRef<maplibregl.GeolocateControl>(null);
  const [spots, setSpots] = useState<{ pin: MapPin; el: HTMLElement }[]>([]);
  const space = useRef(padding);
  space.current = padding;
  const unavailable = useRef(onUnavailable);
  unavailable.current = onUnavailable;

  useEffect(() => {
    let m: MapInstance;
    try {
      m = createMap(box.current!, tone);
    } catch {
      unavailable.current?.();
      return;
    }
    map.current = m;
    gps.current = new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true },
      fitBoundsOptions: { maxZoom: 16 },
    });
    m.addControl(gps.current, "top-right");
    // Con el mapa lejos solo se ven los íconos; de cerca, también los nombres.
    const names = () => box.current?.classList.toggle("rl-map-names", m.getZoom() > 14.7);
    m.on("zoom", names);
    names();
    return () => {
      map.current = null;
      m.remove();
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const markers: Marker[] = [];
    const next = pins.map((pin) => {
      const el = document.createElement("div");
      markers.push(
        new maplibregl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([pin.longitude, pin.latitude])
          .addTo(m),
      );
      return { pin, el };
    });
    setSpots(next);
    if (pins.length > 0) {
      const bounds = new maplibregl.LngLatBounds();
      for (const p of pins) bounds.extend([p.longitude, p.latitude]);
      m.fitBounds(bounds, {
        padding: extra(space.current, 56),
        maxZoom: 15.6,
        pitch: 38,
        bearing: -14,
        duration: calm() ? 0 : 1100,
      });
    }
    return () => markers.forEach((marker) => marker.remove());
  }, [pins]);

  useEffect(() => {
    const pin = pins.find((p) => p.id === selected);
    if (!pin) return;
    map.current?.flyTo({
      center: [pin.longitude, pin.latitude],
      zoom: Math.max(map.current.getZoom(), 16.4),
      pitch: 52,
      bearing: -20,
      padding: space.current,
      duration: calm() ? 0 : 1300,
      curve: 1.25,
    });
  }, [selected, pins]);

  return (
    <div
      ref={box}
      role="region"
      aria-label="Mapa de Loja con los negocios"
      className="rl-map"
      data-tone={tone}
    >
      {spots.map(({ pin, el }) =>
        createPortal(
          <button
            type="button"
            className="rl-pin"
            data-selected={pin.id === selected || undefined}
            data-dim={pin.dim || undefined}
            data-featured={pin.featured || undefined}
            style={{ "--pin": pin.color, "--pin-ink": inkOn(pin.color) } as CSSProperties}
            aria-label={pin.label}
            aria-pressed={pin.id === selected}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(pin.id);
            }}
          >
            <span className="rl-pin-drop" aria-hidden="true">
              {pin.icon}
            </span>
            <span className="rl-pin-name" aria-hidden="true">
              {pin.label}
            </span>
          </button>,
          el,
          pin.id,
        ),
      )}
    </div>
  );
}

const extra = (p: Props["padding"], n: number) => ({
  top: p.top + n,
  bottom: p.bottom + n,
  left: p.left + n,
  right: p.right + n,
});
