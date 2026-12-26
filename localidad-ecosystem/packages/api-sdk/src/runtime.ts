import type { ModuleKey } from "./index";

export interface RuntimeConfig {
  apiUrl: string;
  portalUrl: string;
  siteUrlTemplate: string;
  /** Estilo de mapa compatible con MapLibre. */
  mapStyleUrl: string;
  remotes: Partial<Record<ModuleKey, string>>;
}

declare global {
  interface Window {
    __LOCALIDAD__?: Partial<RuntimeConfig>;
  }
}

/**
 * Configuración que Nginx escribe en /config.js al arrancar el contenedor. Los
 * valores por defecto sirven para `pnpm dev`.
 */
export function runtimeConfig(): RuntimeConfig {
  const c = window.__LOCALIDAD__ ?? {};
  return {
    apiUrl: c.apiUrl || "http://localhost:8180",
    portalUrl: c.portalUrl || "http://localhost:4005",
    siteUrlTemplate: c.siteUrlTemplate || "http://{tenant}.localhost:4000",
    mapStyleUrl: c.mapStyleUrl || "https://tiles.openfreemap.org/styles/liberty",
    remotes: {
      catalog: c.remotes?.catalog || "http://localhost:4001/mf-manifest.json",
      promos: c.remotes?.promos || "http://localhost:4002/mf-manifest.json",
      reservations: c.remotes?.reservations || "http://localhost:4003/mf-manifest.json",
      orders: c.remotes?.orders || "http://localhost:4004/mf-manifest.json",
    },
  };
}

/** Dirección pública de un negocio: su dominio propio o el subdominio. */
export function siteUrl(site: { tenant_id: string; domain: string | null }) {
  return site.domain
    ? `https://${site.domain}`
    : runtimeConfig().siteUrlTemplate.replace("{tenant}", site.tenant_id);
}

export function whatsappUrl(phone: string, text?: string) {
  const number = phone.replace(/\D/g, "");
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function directionsUrl(place: { latitude: number; longitude: number }) {
  return `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;
}

/** "30 minutos", "1 hora", "24 horas". */
export function duration(minutes: number) {
  const [n, one, many] =
    minutes % 60 === 0 ? [minutes / 60, "hora", "horas"] : [minutes, "minuto", "minutos"];
  return `${n} ${n === 1 ? one : many}`;
}

export const money = (value: number, currency = "USD") =>
  new Intl.NumberFormat("es-EC", { style: "currency", currency }).format(value);
