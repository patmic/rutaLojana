import {
  ApiClient,
  assetUrl,
  mediumUrl,
  runtimeConfig,
  smallUrl,
  type Site,
  type SiteSummary,
} from "@localidad/api-sdk";
import { whenCalm } from "@localidad/map-kit";
import { handOver, isLite } from "@localidad/site-kit";
import { warmHeading } from "@localidad/theme-templates";
import { useEffect, useRef, useState } from "react";

/**
 * Qué se prepara antes de que lo pidan. De tres negocios a cada lado llega lo que hace falta
 * para pintar su portada: datos, foto y letra. Los más próximos quedan además abiertos de
 * verdad, detrás. Tener siete páginas vivas gastaría la memoria y los datos del celular para
 * ganar unas décimas; con la portada en el equipo, la que falte abre casi igual de rápido.
 */
const COVERS = 3;

export const thrifty = () =>
  !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

/** Cuántas páginas vivas a cada lado soporta este equipo. */
function reach(desktop: boolean) {
  const { deviceMemory = 4, hardwareConcurrency = 4 } = navigator as Navigator & {
    deviceMemory?: number;
  };
  if (thrifty() || isLite() || deviceMemory <= 2) return 0;
  return desktop && deviceMemory >= 8 && hardwareConcurrency >= 8 ? 2 : 1;
}

/** Los vecinos, del más al menos probable: primero hacia donde se viene caminando. */
const neighbors = (line: string[], at: number, far: number, step: 1 | -1) =>
  Array.from({ length: far }, (_, i) => [line[at + step * (i + 1)], line[at - step * (i + 1)]])
    .flat()
    .filter((id): id is string => !!id);

export function useAhead({
  line,
  here,
  inside,
  hint,
  desktop,
  sites,
}: {
  /** Los negocios en el orden en que se recorren. */
  line: string[];
  here?: string;
  /** Ya está abierto: lo que falta preparar son sus vecinos. */
  inside: boolean;
  /** Al que apunta el mouse o el dedo: es casi seguro el que sigue. */
  hint?: string;
  desktop: boolean;
  sites?: SiteSummary[];
}) {
  const at = here ? line.indexOf(here) : -1;
  const last = useRef(at);
  const step = useRef<1 | -1>(1);
  if (at !== last.current) {
    step.current = at < last.current ? -1 : 1;
    last.current = at;
  }
  const near = at < 0 ? [] : neighbors(line, at, reach(desktop), step.current);
  const covers = at < 0 ? [] : neighbors(line, at, isLite() ? 1 : COVERS, step.current);
  const first = [hint, inside ? undefined : here].filter((id): id is string => !!id);
  // La versión ligera adelanta portadas, pero no abre páginas que nadie ha pedido.
  const pages = thrifty() || isLite() ? [] : [...new Set([...first, ...near])];
  useCovers(thrifty() ? [] : [...new Set([...first, ...covers])], sites, desktop);
  return pages;
}

const fetched = new Map<string, number>();
const themes = new Map<string, Site>();
/** Los datos se vuelven a pedir pronto: el negocio pudo cambiar su horario o su portada. */
const AGAIN_MS = 90_000;

export const knownSite = (id: string) => themes.get(id);

function useCovers(ids: string[], sites: SiteSummary[] | undefined, desktop: boolean) {
  const key = ids.join();
  useEffect(() => {
    if (!sites || !key) return;
    let live = true;
    // Mientras la persona pasa de largo no se pide nada.
    let wait = () => {};
    const timer = setTimeout(() => {
      wait = whenCalm(async () => {
        for (const id of key.split(",")) {
          const site = sites.find((s) => s.tenant_id === id);
          if (!live) return;
          if (site) await cover(site, desktop);
        }
      });
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
      wait();
    };
  }, [key, sites, desktop]);
}

async function cover({ tenant_id: id, image_url }: SiteSummary, desktop: boolean) {
  if (Date.now() - (fetched.get(id) ?? 0) < AGAIN_MS) return;
  fetched.set(id, Date.now());
  // La misma versión de la foto que va a elegir el navegador en su página: la más cercana.
  const width = (desktop ? 400 : innerWidth) * devicePixelRatio;
  const photo =
    width <= 830 ? smallUrl(image_url) : width <= 1310 ? mediumUrl(image_url) : assetUrl(image_url);
  if (photo) new Image().src = photo;
  try {
    const api = new ApiClient({ baseUrl: runtimeConfig().apiUrl, tenantId: id });
    const site = await api.get("/api/public/site");
    themes.set(id, site);
    handOver(site);
    // Una letra nueva obliga a medir otra vez toda la pantalla: en un teléfono lento se siente.
    if (!isLite()) warmHeading(site.theme);
  } catch {
    // Solo era un adelanto: su página lo vuelve a pedir.
    fetched.delete(id);
  }
}

/** El negocio sobre el que se detiene el mouse, o el que se empieza a tocar. */
export function useHint() {
  const [hint, setHint] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const look = (e: { target: EventTarget; pointerType: string }) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-row], [data-id]");
    clearTimeout(timer.current);
    const id = el?.dataset.row ?? el?.dataset.id;
    if (id) timer.current = setTimeout(() => setHint(id), e.pointerType === "mouse" ? 120 : 0);
  };
  return [hint, look] as const;
}
