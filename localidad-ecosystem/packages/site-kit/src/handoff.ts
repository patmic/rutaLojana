import type { Site } from "@localidad/api-sdk";
import { read, write } from "./store";

/** Así reconoce la página que está dentro de la app, y no en otra vista previa. */
export const APP_FRAME = "ruta-lojana";
const FRESH_MS = 2 * 60_000;
const key = (tenantId: string) => `rl:sitio:${tenantId}`;
const visit = () => sessionStorage;

/** La app ya pidió los datos del negocio: su página los usa y se ahorra ese viaje. */
export const handOver = (site: Site) => write(key(site.tenant_id), { at: Date.now(), site }, visit);

export function received(tenantId: string): Site | null {
  if (window.name !== APP_FRAME) return null;
  const saved = read<{ at: number; site: Site }>(key(tenantId), visit);
  return saved && Date.now() - saved.at < FRESH_MS ? saved.site : null;
}
