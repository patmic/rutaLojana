import { ApiClient, ApiError, runtimeConfig } from "@localidad/api-sdk";

const valid = /^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])$/;

/**
 * Averigua de qué negocio es esta página, en este orden: ?tenant=, ruta /n/<id>,
 * subdominio de la dirección configurada y dominio propio. Devuelve null si no
 * corresponde a ninguno.
 */
export async function resolveTenant(url = new URL(location.href)): Promise<string | null> {
  const { apiUrl, siteUrlTemplate } = runtimeConfig();
  const direct = url.searchParams.get("tenant") ?? /^\/n\/([^/]+)/.exec(url.pathname)?.[1];
  if (direct) return valid.test(direct) ? direct : null;

  // "http://{tenant}.localhost:4000" -> todo lo que termine en ".localhost"
  const suffix = /\{tenant\}(\.[^:/]+)/.exec(siteUrlTemplate)?.[1];
  if (suffix && url.hostname.endsWith(suffix)) {
    const id = url.hostname.slice(0, -suffix.length);
    return valid.test(id) ? id : null;
  }
  if (suffix && `.${url.hostname}` === suffix) return null;
  if (/^[\d.]+$/.test(url.hostname)) return null;
  try {
    const api = new ApiClient({ baseUrl: apiUrl });
    return (await api.get("/api/public/resolve", { query: { host: url.hostname } })).tenant_id;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}
