import { runtimeConfig, type SiteSummary } from "@localidad/api-sdk";
import { frameUrl } from "./open";

/**
 * Baja de antemano los archivos con que se abre cualquier negocio, sin ejecutarlos: no cuesta
 * fluidez, y el primero que se toque abre sin esperar a la red.
 */
export async function warmFiles(site: SiteSummary) {
  const page = new URL(frameUrl(site), location.href);
  if (page.origin !== location.origin) return;
  const get = (url: string) => fetch(url, { priority: "low" });
  try {
    const html = await (await get(page.href)).text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const files = [
      ...doc.querySelectorAll<HTMLElement>(
        "script[src], link[rel=modulepreload], link[rel=stylesheet]",
      ),
    ].map((el) => el.getAttribute("src") ?? el.getAttribute("href")!);
    const menu = runtimeConfig().remotes.catalog;
    if (menu) {
      const { exposes } = (await (await get(menu)).json()) as {
        exposes: { assets: { js: { sync: string[] }; css: { sync: string[] } } }[];
      };
      for (const { assets } of exposes)
        files.push(...[...assets.js.sync, ...assets.css.sync].map((f) => new URL(f, menu).href));
    }
    // De uno en uno: lo que la persona pida mientras tanto pasa primero.
    for (const file of files) {
      const { href, origin } = new URL(file, page);
      if (origin === location.origin) await (await get(href)).blob();
    }
  } catch {
    // Solo era un adelanto.
  }
}
