import { Button } from "@localidad/design-system";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

const LOJA: L.LatLngTuple = [-3.9931, -79.2042];
const icon = L.divIcon({
  html: '<span class="rl-pin"></span>',
  className: "",
  iconSize: [32, 32],
  iconAnchor: [16, 36],
});
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** Un toque en el mapa ubica el negocio; el marcador también se arrastra. */
export function LocationPicker({
  latitude,
  longitude,
  onChange,
}: {
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number | null, lng: number | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const start = useRef<L.LatLngTuple>(
    latitude !== null && longitude !== null ? [latitude, longitude] : LOJA,
  );

  useEffect(() => {
    const m = L.map(box.current!, { center: start.current, zoom: 15, scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    m.on("click", (e) => change.current(round(e.latlng.lat), round(e.latlng.lng)));
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (latitude === null || longitude === null) return;
    const marker = L.marker([latitude, longitude], {
      icon,
      draggable: true,
      title: "Ubicación del negocio",
    }).addTo(map.current!);
    marker.on("dragend", () => {
      const p = marker.getLatLng();
      change.current(round(p.lat), round(p.lng));
    });
    return () => {
      marker.remove();
    };
  }, [latitude, longitude]);

  const here = () =>
    navigator.geolocation?.getCurrentPosition(({ coords }) => {
      change.current(round(coords.latitude), round(coords.longitude));
      map.current?.setView([coords.latitude, coords.longitude], 17);
    });

  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold">Ubicación en el mapa</p>
      <div
        ref={box}
        role="application"
        aria-label="Mapa para ubicar el negocio"
        className="isolate h-64 rounded-control border border-line"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={here}>
          Usar mi ubicación
        </Button>
        {latitude !== null && (
          <Button variant="ghost" size="sm" onClick={() => onChange(null, null)}>
            Quitar del mapa
          </Button>
        )}
        <span className="text-sm text-muted">
          {latitude === null ? "Toca el mapa para ubicar el negocio." : `${latitude}, ${longitude}`}
        </span>
      </div>
    </div>
  );
}
