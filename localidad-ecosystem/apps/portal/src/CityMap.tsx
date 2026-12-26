import { directionsUrl, siteUrl, type SiteSummary } from "@localidad/api-sdk";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

const LOJA: L.LatLngTuple = [-3.9931, -79.2042];

interface Props {
  sites: SiteSummary[];
  selected?: string;
  onSelect: (id: string) => void;
}

/** Los textos vienen de los negocios: se insertan como texto, nunca como HTML. */
function popup(site: SiteSummary) {
  const box = document.createElement("div");
  const add = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string) => {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    box.append(el);
    return el;
  };
  add("strong", "block text-base", site.display_name);
  if (site.address) add("span", "block text-sm", site.address);
  add("a", "mr-4 inline-block py-2 text-base font-semibold", "Entrar").href = siteUrl(site);
  const go = add("a", "inline-block py-2 text-base font-semibold", "Cómo llegar");
  go.href = directionsUrl({ latitude: site.latitude!, longitude: site.longitude! });
  go.target = "_blank";
  go.rel = "noreferrer";
  return box;
}

function pin(site: SiteSummary) {
  const el = document.createElement("span");
  el.className = "rl-pin";
  el.style.background = site.color;
  return L.divIcon({
    html: el,
    className: "",
    iconSize: [32, 32],
    iconAnchor: [16, 36],
    popupAnchor: [0, -34],
  });
}

export function CityMap({ sites, selected, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    const m = L.map(box.current!, { center: LOJA, zoom: 14, scrollWheelZoom: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    map.current = m;
    // Al girar el celular cambia el tamaño del mapa.
    const observer = new ResizeObserver(() => m.invalidateSize());
    observer.observe(box.current!);
    return () => {
      observer.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current!;
    const layer = L.layerGroup().addTo(m);
    const points: L.LatLngTuple[] = [];
    for (const s of sites) {
      if (s.latitude === null || s.longitude === null) continue;
      const at: L.LatLngTuple = [s.latitude, s.longitude];
      points.push(at);
      const marker = L.marker(at, { icon: pin(s), title: s.display_name, alt: s.display_name });
      marker
        .bindPopup(popup(s))
        .on("click", () => select.current(s.tenant_id))
        .addTo(layer);
      markers.current.set(s.tenant_id, marker);
    }
    if (points.length > 0) m.fitBounds(points, { padding: [48, 48], maxZoom: 16, animate: false });
    return () => {
      layer.remove();
      markers.current.clear();
    };
  }, [sites]);

  useEffect(() => {
    const marker = selected ? markers.current.get(selected) : undefined;
    if (!marker) return;
    map.current!.setView(marker.getLatLng(), 17);
    marker.openPopup();
  }, [selected]);

  return (
    <div
      ref={box}
      role="region"
      aria-label="Mapa de Loja con los negocios"
      className="isolate size-full"
    />
  );
}
