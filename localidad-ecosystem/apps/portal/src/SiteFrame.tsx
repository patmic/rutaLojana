import { smallUrl, type SiteSummary } from "@localidad/api-sdk";
import { cx, Empty } from "@localidad/design-system";
import { useEffect, useRef, useState } from "react";
import { frameUrl } from "./open";

/** La que se ve, la que viene y la anterior. */
const KEEP = 3;
const FADE_MS = 320;
/** Si la página no avisa que está lista, se muestra igual. */
const PATIENCE_MS = 2500;

const thrifty = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

/**
 * Las páginas de los negocios, dentro del panel. Van en marcos porque cada una
 * trae su propio tema y sus módulos, y así el mapa no se vuelve a cargar.
 *
 * La siguiente se prepara antes de que la pidan y la anterior queda detrás hasta
 * que la nueva está pintada: el cambio es un fundido, sin pantallas a medias.
 */
export function SiteFrames({
  active,
  view,
  next,
  patience,
  room,
  sites,
}: {
  /** El negocio abierto; sin valor, el panel muestra otra cosa. */
  active?: string;
  /** La sección pedida. Sin valor, se deja como está: se está yendo, o se regresa a ella. */
  view?: string;
  /** El que probablemente se abra después. */
  next?: string;
  /** Cuánto esperar, en milisegundos, antes de prepararlo. */
  patience: number;
  /** Lo que ocupan arriba a la derecha los botones del panel, en píxeles. */
  room: number;
  sites?: SiteSummary[];
}) {
  const list = useRef<{ id: string; src: string }[]>([]);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set());
  const [warm, setWarm] = useState<string>();
  // El que ya terminó de aparecer: hasta entonces, detrás sigue el anterior.
  const [settled, setSettled] = useState<string>();
  const siteOf = (id?: string) => sites?.find((s) => s.tenant_id === id);

  const created = useRef<string>(undefined);
  const add = (id: string | undefined, section: string) => {
    const site = siteOf(id);
    if (!site || list.current.some((f) => f.id === id)) return;
    list.current = [...list.current, { id: site.tenant_id, src: frameUrl(site, section) }];
    created.current = id;
  };
  add(active, view ?? "");
  add(warm, "");
  while (list.current.length > KEEP) {
    const old = list.current.find((f) => ![active, warm, settled].includes(f.id));
    if (!old) break;
    list.current = list.current.filter((f) => f !== old);
  }
  const alive = list.current.map((f) => f.id).join();
  useEffect(() => {
    setReady((r) => new Set([...r].filter((id) => alive.split(",").includes(id))));
  }, [alive]);

  const isReady = !!active && ready.has(active);
  useEffect(() => {
    if (!active) return;
    if (!isReady) return;
    // La página cuenta la visita solo cuando de verdad se ve.
    frames.current.get(active)?.contentWindow?.postMessage({ type: "rl:visible", room }, "*");
    const timer = setTimeout(() => setSettled(active), FADE_MS);
    return () => clearTimeout(timer);
  }, [active, isReady, room]);

  // Una página que ya estaba abierta va a la sección que se pidió.
  useEffect(() => {
    const site = siteOf(active);
    if (!site || view === undefined) return;
    if (created.current === active) {
      created.current = undefined;
      if (list.current.find((f) => f.id === active)?.src === frameUrl(site, view)) return;
    }
    const url = new URL(frameUrl(site, view || "carta"), location.href).href;
    const page = frames.current.get(active!)?.contentWindow;
    try {
      // Llegar desde la app empieza un camino nuevo: "atrás" vuelve al mapa.
      page?.dispatchEvent(new CustomEvent("rl:ir", { detail: view || "carta" }));
    } catch {
      // En desarrollo el negocio está en otra dirección: solo se pierde ese detalle.
    }
    page?.location.replace(url);
  }, [active, view]);

  // Se prepara con la abierta ya lista y el equipo desocupado: no estorba al mapa.
  useEffect(() => {
    if (!next || thrifty() || (active && !isReady)) return;
    let idle = 0;
    const timer = setTimeout(() => {
      if ("requestIdleCallback" in window)
        idle = requestIdleCallback(() => setWarm(next), { timeout: 2000 });
      else setWarm(next);
    }, patience);
    return () => {
      clearTimeout(timer);
      if (idle) cancelIdleCallback(idle);
    };
  }, [next, active, isReady, patience]);

  // La barra del navegador toma el color del negocio que se ve, y al salir, el de la app.
  const colors = useRef(new Map<string, string>());
  const tint = (active && colors.current.get(active)) || undefined;
  useEffect(() => {
    if (!tint) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const before = meta?.content;
    if (meta) meta.content = tint;
    return () => {
      if (meta && before) meta.content = before;
    };
  }, [tint]);

  const markReady = (id: string) => setReady((r) => (r.has(id) ? r : new Set([...r, id])));
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; color?: string } | null;
      if (data?.type !== "rl:lista") return;
      for (const [id, f] of frames.current) {
        if (f.contentWindow !== e.source) continue;
        if (data.color && /^#[0-9a-f]{6}$/i.test(data.color)) colors.current.set(id, data.color);
        markReady(id);
      }
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);

  const site = siteOf(active);
  if (active && sites && !site)
    return (
      <div className="p-5">
        <Empty title="Este negocio no está disponible">
          <a href="#/mapa" className="font-semibold text-ink underline">
            Volver a la ruta
          </a>
        </Empty>
      </div>
    );
  const image = site && smallUrl(site.image_url);
  return (
    <div className="absolute inset-0 overflow-hidden bg-background">
      {site && !isReady && settled !== active && (
        <div
          key={active}
          role="status"
          className="absolute inset-0 z-1 bg-background transition-opacity duration-200 starting:opacity-0"
        >
          {/* La misma portada, en el mismo lugar que tendrá en su página. */}
          <div
            className="relative h-[calc(100%-3.5rem)] overflow-hidden"
            style={{ background: site.color }}
          >
            {image && (
              <img src={image} alt="" className="absolute inset-0 size-full object-cover" />
            )}
            <div className="absolute inset-0 bg-linear-to-t from-black/90 via-black/35 via-50% to-black/10" />
          </div>

          <span className="sr-only">Abriendo {site.display_name}</span>
        </div>
      )}
      {list.current.map(({ id, src }) => {
        const on = id === active;
        const behind = !on && id === settled && !!active;
        return (
          <iframe
            key={id}
            ref={(el) => {
              if (el) frames.current.set(id, el);
              else frames.current.delete(id);
            }}
            title={siteOf(id)?.display_name}
            src={src}
            allow="fullscreen; camera; geolocation; accelerometer; gyroscope"
            onLoad={() => setTimeout(() => markReady(id), PATIENCE_MS)}
            inert={!on}
            aria-hidden={!on || undefined}
            tabIndex={on ? undefined : -1}
            className={cx(
              "absolute inset-0 size-full",
              on && "z-2 transition-opacity duration-300 ease-out motion-reduce:transition-none",
              on && !isReady && "opacity-0",
              // Fuera de la pantalla sus animaciones se detienen solas.
              !on && !behind && "translate-x-[200%] opacity-0",
            )}
          />
        );
      })}
    </div>
  );
}
