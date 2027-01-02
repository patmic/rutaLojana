import { whenCalm } from "@localidad/map-kit";
import { smallUrl, type SiteSummary } from "@localidad/api-sdk";
import { cx, Empty } from "@localidad/design-system";
import { useEffect, useRef, useState } from "react";
import { APP_FRAME, isLite } from "@localidad/site-kit";
import { isDark, isVivid } from "@localidad/theme-templates";
import { knownSite } from "./ahead";
import { frameUrl } from "./open";

const FADE_MS = 320;
/** Si la página no avisa que está lista, se muestra igual. */
const PATIENCE_MS = 2500;
/** En la versión ligera, primero termina la animación y después se carga la página. */
const TURN_MS = 340;

/**
 * Las páginas de los negocios, dentro del panel. Van en marcos porque cada una
 * trae su propio tema y sus módulos, y así el mapa no se vuelve a cargar.
 *
 * Las que siguen se preparan antes de que las pidan, de una en una, y la anterior queda
 * detrás hasta que la nueva está pintada: el cambio es un fundido, sin pantallas a medias.
 */
export function SiteFrames({
  active,
  view,
  ahead,
  room,
  sites,
}: {
  /** El negocio abierto; sin valor, el panel muestra otra cosa. */
  active?: string;
  /** La sección pedida. Sin valor, se deja como está: se está yendo, o se regresa a ella. */
  view?: string;
  /** Los que probablemente se abran después, del más al menos probable. */
  ahead: string[];
  /** Lo que ocupan arriba a la derecha los botones del panel, en píxeles. */
  room: number;
  sites?: SiteSummary[];
}) {
  const list = useRef<{ id: string; src: string }[]>([]);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const [ready, setReady] = useState<ReadonlySet<string>>(new Set());
  const [warm, setWarm] = useState<string[]>([]);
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
  const [arrived, setArrived] = useState<string>();
  useEffect(() => {
    if (!active || !isLite()) return;
    const timer = setTimeout(() => setArrived(active), TURN_MS);
    return () => clearTimeout(timer);
  }, [active]);
  if (!isLite() || arrived === active) add(active, view ?? "");
  for (const id of warm) if (ahead.includes(id)) add(id, "");
  // La que se ve, las que vienen y una más: la última que se dejó.
  while (list.current.length > ahead.length + 2) {
    const old = list.current.find((f) => ![active, settled, ...ahead].includes(f.id));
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
    return () => {
      clearTimeout(timer);
      frames.current.get(active)?.contentWindow?.postMessage({ type: "rl:oculta" }, "*");
    };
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
    frames.current.get(active!)?.contentWindow?.location.replace(url);
  }, [active, view]);

  // De una en una, con la anterior ya lista y el equipo desocupado: no estorba al mapa. Si la
  // persona sigue moviéndose, la espera empieza de nuevo y solo se prepara donde se detiene.
  const loading = list.current.some((f) => !ready.has(f.id));
  const next = loading ? undefined : ahead.find((id) => !list.current.some((f) => f.id === id));
  const order = ahead.join();
  useEffect(() => {
    if (!next) return;
    let idle = 0;
    let wait = () => {};
    const go = () => setWarm((w) => [...w.filter((id) => id !== next).slice(-7), next]);
    const timer = setTimeout(
      () => {
        wait = whenCalm(() => {
          if ("requestIdleCallback" in window) idle = requestIdleCallback(go, { timeout: 1500 });
          else go();
        });
      },
      list.current.length ? 350 : 800,
    );
    return () => {
      clearTimeout(timer);
      wait();
      if (idle) cancelIdleCallback(idle);
    };
  }, [next, order]);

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

  const now = useRef({ active, room });
  now.current = { active, room };
  const markReady = (id: string) => setReady((r) => (r.has(id) ? r : new Set([...r, id])));
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; color?: string } | null;
      if (data?.type !== "rl:lista") return;
      for (const [id, f] of frames.current) {
        if (f.contentWindow !== e.source) continue;
        if (data.color && /^#[0-9a-f]{6}$/i.test(data.color)) colors.current.set(id, data.color);
        markReady(id);
        // Si tardó, ya se mostró sin esperarla y el aviso llegó antes de que pudiera oírlo.
        if (id === now.current.active)
          f.contentWindow?.postMessage({ type: "rl:visible", room: now.current.room }, "*");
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
  // Con los datos ya adelantados, la espera tiene la forma de su portada.
  const palette = site && knownSite(site.tenant_id)?.theme.colors;
  const block = !!image && !!palette && isVivid(palette.background) && !isDark(palette.background);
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
            style={{ background: block ? palette.background : site.color }}
          >
            {image && (
              <img
                src={image}
                alt=""
                className={cx("absolute inset-0 w-full object-cover", block ? "h-3/5" : "h-full")}
              />
            )}
            {!block && (
              <div className="absolute inset-0 bg-linear-to-t from-black/92 via-black/45 via-52% to-black/15" />
            )}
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
            name={APP_FRAME}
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
