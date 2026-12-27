import type { Map as MapInstance, Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { createMap, LOJA, maplibregl } from "./create";
import "./map.css";

export interface Point {
  latitude: number;
  longitude: number;
}

/** Marca un punto tocando el mapa o arrastrando el marcador. */
export function PointPicker({
  value,
  disabled = false,
  onChange,
}: {
  value: Point | null;
  /** Muestra el punto sin dejar moverlo. */
  disabled?: boolean;
  onChange: (point: Point) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MapInstance>(null);
  const marker = useRef<Marker>(null);
  const [failed, setFailed] = useState(false);
  const change = useRef(onChange);
  change.current = onChange;
  const locked = useRef(disabled);
  locked.current = disabled;

  useEffect(() => {
    let m: MapInstance;
    try {
      m = createMap(box.current!, "day", value ? 16.5 : 14);
    } catch {
      setFailed(true);
      return;
    }
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }),
      "top-right",
    );
    const pin = new maplibregl.Marker({ color: "#c2410c", draggable: !disabled });
    const send = () => {
      const { lng, lat } = pin.getLngLat();
      change.current({ latitude: round(lat), longitude: round(lng) });
    };
    pin.on("dragend", send);
    m.on("click", (e) => {
      if (locked.current) return;
      pin.setLngLat(e.lngLat);
      send();
    });
    marker.current = pin;
    return () => {
      map.current = null;
      m.remove();
    };
  }, []);

  useEffect(() => {
    marker.current?.setDraggable(!disabled);
  }, [disabled]);

  const lat = value?.latitude;
  const lng = value?.longitude;
  useEffect(() => {
    const pin = marker.current;
    const m = map.current;
    if (!pin || !m) return;
    if (lat === undefined || lng === undefined) {
      pin.remove();
      return;
    }
    pin.setLngLat([lng, lat]).addTo(m);
    if (!m.getBounds().contains([lng, lat])) m.jumpTo({ center: [lng, lat] });
  }, [lat, lng]);

  if (failed) {
    return (
      <p className="rounded-control border border-line px-4 py-3">
        Este equipo no puede mostrar el mapa. Escribe la latitud y la longitud.
      </p>
    );
  }
  return (
    <div
      ref={box}
      role="application"
      aria-label={`Mapa para marcar la ubicación. Centro: ${LOJA[1]}, ${LOJA[0]}`}
      className="rl-map rl-map-picker"
    />
  );
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;
