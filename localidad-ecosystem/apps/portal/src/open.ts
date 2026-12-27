import { siteUrl, smallUrl, type SiteSummary } from "@localidad/api-sdk";

/**
 * Deja lista la portada del negocio para que su página la dibuje de inmediato
 * (ver shell-host/index.html). La foto tocada crece hasta ser la portada con una
 * transición entre documentos; donde no existe, la página abre normal.
 */
export function prepareOpening(site: SiteSummary, card: Element) {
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
  for (const el of document.querySelectorAll<HTMLElement>("[data-cover]")) {
    el.style.viewTransitionName = "";
  }
  const cover = card.querySelector<HTMLElement>("[data-cover]");
  if (cover) cover.style.viewTransitionName = "portada";
}

export const openHref = (site: SiteSummary, view = "") => siteUrl(site) + (view ? `#${view}` : "");
