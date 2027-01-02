import type { ModuleKey } from "./index";

export interface RuntimeConfig {
  apiUrl: string;
  portalUrl: string;
  siteUrlTemplate: string;
  remotes: Partial<Record<ModuleKey, string>>;
}

declare global {
  interface Window {
    __LOCALIDAD__?: Partial<RuntimeConfig>;
  }
}

/** Detrás de una sola dirección los valores son rutas: "/" o "/mfe/orders/…". */
const absolute = (value: string) =>
  value.startsWith("/") ? (location.origin + value).replace(/\/$/, "") : value;

/**
 * Configuración que Nginx escribe en /config.js al arrancar el contenedor. Los
 * valores por defecto sirven para `pnpm dev`.
 */
export function runtimeConfig(): RuntimeConfig {
  const c = window.__LOCALIDAD__ ?? {};
  return {
    apiUrl: absolute(c.apiUrl || "http://localhost:8180"),
    portalUrl: c.portalUrl || "http://localhost:4005",
    siteUrlTemplate: c.siteUrlTemplate || "http://{tenant}.localhost:4000",
    remotes: {
      catalog: absolute(c.remotes?.catalog || "http://localhost:4001/mf-manifest.json"),
      promos: absolute(c.remotes?.promos || "http://localhost:4002/mf-manifest.json"),
      reservations: absolute(c.remotes?.reservations || "http://localhost:4003/mf-manifest.json"),
      orders: absolute(c.remotes?.orders || "http://localhost:4004/mf-manifest.json"),
      loyalty: absolute(c.remotes?.loyalty || "http://localhost:4006/mf-manifest.json"),
    },
  };
}

/**
 * Página del negocio dentro de la app. Aquí la sesión del cliente sirve para
 * todos, por eso el portal enlaza aquí aunque el negocio tenga dominio propio.
 */
export function siteUrl(site: { tenant_id: string }) {
  return runtimeConfig().siteUrlTemplate.replace("{tenant}", site.tenant_id);
}

/** Imagen o archivo del negocio. Los de media-service llegan como ruta. */
export function assetUrl(url: string): string;
export function assetUrl(url: string | null | undefined): string | undefined;
export function assetUrl(url: string | null | undefined) {
  if (!url) return undefined;
  return url.startsWith("/api/") ? runtimeConfig().apiUrl + url : url;
}

const sized = (url: string | null | undefined, size: "s" | "m") =>
  assetUrl(url?.replace(/(\/api\/media\/files\/.+?)(?:-s)?\.(jpg|png)$/, `$1-${size}.$2`));
/** Versión liviana de una foto subida al panel, para listas. Mide 640 de ancho. */
export const smallUrl = (url: string | null | undefined) => sized(url, "s");
/** La que llena la pantalla de un celular. Mide 1080 de ancho. */
export const mediumUrl = (url: string | null | undefined) => sized(url, "m");

export function whatsappUrl(phone: string, text?: string) {
  const number = phone.replace(/\D/g, "");
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function directionsUrl(place: { latitude: number; longitude: number }) {
  return `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;
}

export const money = (value: number, currency = "USD") =>
  new Intl.NumberFormat("es-EC", { style: "currency", currency }).format(value);
