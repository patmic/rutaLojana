import type { components } from "./schema";
import { runtimeConfig } from "./runtime";

/**
 * Cuenta qué se mira y se busca, sin decir quién: no viaja la cuenta, el correo
 * ni nada del dispositivo. Sin negocio, cuenta para toda la ruta.
 */
export function sendDemand(
  kind: components["schemas"]["DemandKind"],
  key?: string,
  tenantId?: string,
) {
  const query = tenantId ? `?tenant=${encodeURIComponent(tenantId)}` : "";
  const body = new Blob([JSON.stringify([{ kind, key }])], { type: "text/plain" });
  navigator.sendBeacon?.(`${runtimeConfig().apiUrl}/api/demand${query}`, body);
}
