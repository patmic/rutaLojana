import { Compass, Rotate3d } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { loadPannellum, type PannellumViewer } from "./pannellum";
import "./viewer.css";

export interface Spot {
  id: string;
  yaw: number;
  pitch: number;
  /** Texto para lectores de pantalla: "Mesa 4, 2 puestos, libre". */
  label: string;
  content: ReactNode;
  state: "free" | "off" | "selected";
}

interface Props {
  src: string;
  /** Imagen liviana que se ve mientras llega la grande. */
  poster?: string;
  initialYaw?: number;
  spots: Spot[];
  onSpot: (id: string) => void;
  /** Gira la vista hasta este punto. */
  focus?: string;
  /** Al colocar mesas en el panel: devuelve el punto que se tocó. */
  onPoint?: (at: { yaw: number; pitch: number }) => void;
  credit?: string;
  className?: string;
}

/** Recorrido de 360 grados con puntos que se tocan. */
export function Panorama({
  src,
  poster,
  initialYaw = 0,
  spots,
  onSpot,
  focus,
  onPoint,
  credit,
  className = "",
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const viewer = useRef<PannellumViewer>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [hosts, setHosts] = useState<Record<string, HTMLElement>>({});
  const [gyro, setGyro] = useState(false);
  const point = useRef(onPoint);
  point.current = onPoint;

  useEffect(() => {
    let v: PannellumViewer | undefined;
    let cancelled = false;
    setState("loading");
    setGyro(false);
    loadPannellum()
      .then((pannellum) => {
        if (cancelled) return;
        v = pannellum.viewer(box.current!, {
          type: "equirectangular",
          panorama: src,
          crossOrigin: "anonymous",
          autoLoad: true,
          yaw: initialYaw,
          pitch: -10,
          hfov: innerWidth < 640 ? 88 : 105,
          minHfov: 55,
          maxHfov: 120,
          showControls: false,
          compass: false,
          // Con el dedo en el visor, la página puede seguir bajando.
          mouseZoom: "fullscreenonly",
          strings: { loadingLabel: "", loadButtonLabel: "" },
        });
        viewer.current = v;
        v.on("load", () => setState("ready"));
        v.on("error", () => setState("failed"));
      })
      .catch(() => {
        if (!cancelled) setState("failed");
      });
    return () => {
      cancelled = true;
      viewer.current = null;
      setHosts({});
      v?.destroy();
    };
  }, [src, initialYaw]);

  // Cada punto es un elemento del visor; React dibuja su contenido adentro.
  const placed = spots.map((s) => `${s.id}:${s.yaw}:${s.pitch}`).join();
  useEffect(() => {
    const v = viewer.current;
    if (state !== "ready" || !v) return;
    const created: Record<string, HTMLElement> = {};
    for (const s of spots) {
      v.addHotSpot({
        id: s.id,
        yaw: s.yaw,
        pitch: s.pitch,
        type: "info",
        cssClass: "rl-spot-host",
        createTooltipFunc: (el) => {
          created[s.id] = el;
        },
      });
    }
    setHosts(created);
    return () => {
      setHosts({});
      if (viewer.current === v) for (const id of Object.keys(created)) v.removeHotSpot(id);
    };
  }, [state, placed]);

  useEffect(() => {
    const spot = spots.find((s) => s.id === focus);
    if (state !== "ready" || !spot) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewer.current?.lookAt(spot.pitch + 6, spot.yaw, undefined, calm ? false : 900);
  }, [state, focus]);

  // Un toque coloca el punto; arrastrar solo gira la vista.
  const down = useRef({ x: 0, y: 0 });
  const canTilt =
    state === "ready" && !!viewer.current?.isOrientationSupported() && "ontouchstart" in window;

  return (
    <div className={`rl-pano ${className}`} data-placing={onPoint ? "" : undefined}>
      {poster && (
        <img
          src={poster}
          alt=""
          className="rl-pano-poster"
          data-gone={state === "ready" || undefined}
        />
      )}
      <div
        ref={box}
        className="rl-pano-view"
        onPointerDown={(e) => {
          down.current = { x: e.clientX, y: e.clientY };
        }}
        onClick={(e) => {
          const moved = Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y);
          if (!point.current || moved > 6 || (e.target as Element).closest(".rl-spot")) return;
          const [pitch, yaw] = viewer.current!.mouseEventToCoords(e.nativeEvent);
          point.current({ yaw: round(yaw), pitch: round(pitch) });
        }}
      />
      {spots.map((s) => {
        const host = hosts[s.id];
        return (
          host &&
          createPortal(
            <button
              type="button"
              className="rl-spot"
              data-state={s.state}
              aria-label={s.label}
              aria-pressed={s.state === "selected"}
              disabled={s.state === "off"}
              onClick={() => onSpot(s.id)}
            >
              {s.content}
            </button>,
            host,
            s.id,
          )
        );
      })}
      {state === "loading" && (
        <p className="rl-pano-note" role="status">
          <Rotate3d aria-hidden="true" className="size-5" /> Abriendo el 360…
        </p>
      )}
      {state === "failed" && (
        <p className="rl-pano-note" role="alert">
          No se pudo abrir el 360. Elige en la lista de abajo.
        </p>
      )}
      {canTilt && (
        <button
          type="button"
          className="rl-pano-tilt"
          aria-pressed={gyro}
          onClick={() => {
            const v = viewer.current!;
            if (gyro) v.stopOrientation();
            else v.startOrientation();
            setGyro(!gyro);
          }}
        >
          <Compass aria-hidden="true" className="size-5" />
          {gyro ? "Mover con el dedo" : "Mover con el celular"}
        </button>
      )}
      {credit && <p className="rl-pano-credit">{credit}</p>}
    </div>
  );
}

const round = (n: number) => Math.round(n * 10) / 10;
