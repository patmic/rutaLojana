import { siteUrl, smallUrl, type SiteSummary } from "@localidad/api-sdk";

/** Abre el negocio dentro de la app, al lado del mapa. */
export const openHref = (site: Pick<SiteSummary, "tenant_id">, view = "") =>
  `#/n/${site.tenant_id}${view ? `/${view}` : ""}`;

/** El nombre para lugares angostos: el corto que puso el negocio, o el completo. */
export const shortName = (site: SiteSummary) => site.short_name || site.display_name;

/** Su página, que se carga dentro del panel. */
export const frameUrl = (site: SiteSummary, view = "") => siteUrl(site) + (view ? `#${view}` : "");

/**
 * Deja lista la portada del negocio para que su página la dibuje de inmediato
 * (ver shell-host/index.html).
 */
export function prepareOpening(site: SiteSummary) {
  try {
    sessionStorage.setItem(
      "rl:abrir",
      JSON.stringify({
        id: site.tenant_id,
        name: site.display_name,
        color: site.color,
        image: smallUrl(site.image_url),
      }),
    );
  } catch {
    // Sin almacenamiento: abre igual, solo sin la portada anticipada.
  }
}
