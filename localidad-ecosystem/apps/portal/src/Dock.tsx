import { cx } from "@localidad/design-system";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";

export type Detent = "min" | "card" | "full";

/** Altos a la vista, en píxeles. `full` llega casi hasta la barra de arriba. */
export const DOCK = { min: 82, card: 250, tabs: 54, top: 60 };
const MOVE = 8;
/** Un gesto rápido pasa a la siguiente posición aunque sea corto. */
const FLICK = 0.45;
/** Cuánto hay que moverla, sin prisa, para que cambie. */
const DECIDE = 34;

/**
 * La hoja del celular: una sola pieza para la ruta, sus paradas, los pedidos y los
 * premios. Se arrastra entre tres alturas y el mapa siempre queda detrás.
 */
export function Dock({
  detent,
  onDetent,
  progress,
  header,
  peek,
  children,
}: {
  detent: Detent;
  onDetent: (d: Detent) => void;
  /** Cuánto se ha caminado de la ruta, de 0 a 1. Sin valor, no se camina. */
  progress?: number;
  header: ReactNode;
  /** Lo que se ve en la posición media. */
  peek: ReactNode;
  /** Lo que se ve con la hoja abierta. */
  children: ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  const [room, setRoom] = useState(() => innerHeight - DOCK.top - DOCK.tabs);
  useEffect(() => {
    const size = () => setRoom(innerHeight - DOCK.top - DOCK.tabs);
    addEventListener("resize", size);
    return () => removeEventListener("resize", size);
  }, []);
  const seen = { min: DOCK.min, card: DOCK.card, full: room };

  const drag = useRef<{
    x: number;
    y: number;
    at: number;
    last: number;
    speed: number;
    on: boolean;
  }>(undefined);
  const place = (height: number) => {
    const el = box.current!;
    el.style.setProperty("--seen", `${height}px`);
    el.style.setProperty(
      "--open",
      String(Math.max(0, Math.min(1, (height - DOCK.card) / (room - DOCK.card)))),
    );
  };
  useEffect(() => place(seen[detent]), [detent, room]);

  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button) return;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      at: seen[detent],
      last: e.timeStamp,
      speed: 0,
      on: false,
    };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dy = d.y - e.clientY;
    if (!d.on) {
      if (Math.abs(e.clientX - d.x) > Math.abs(dy) + 2) return void (drag.current = undefined);
      if (Math.abs(dy) < MOVE) return;
      d.on = true;
      d.y = e.clientY;
      box.current!.setPointerCapture(e.pointerId);
      box.current!.dataset.drag = "";
      return;
    }
    const height = d.at + dy;
    // Pasado el tope, cede con resistencia.
    const free = height > room ? room + (height - room) * 0.2 : Math.max(DOCK.min - 14, height);
    const dt = Math.max(1, e.timeStamp - d.last);
    const now = parseFloat(box.current!.style.getPropertyValue("--seen"));
    d.speed = d.speed * 0.6 + ((free - now) / dt) * 0.4;
    d.last = e.timeStamp;
    place(free);
  };
  const up = () => {
    const d = drag.current;
    drag.current = undefined;
    delete box.current!.dataset.drag;
    if (!d?.on) return;
    const now = parseFloat(box.current!.style.getPropertyValue("--seen"));
    const order: Detent[] = ["min", "card", "full"];
    const moved = now - d.at;
    // Con un gesto corto pero decidido basta: se elige la más cercana hacia ese lado.
    const going =
      Math.abs(d.speed) > FLICK
        ? Math.sign(d.speed)
        : Math.abs(moved) > DECIDE
          ? Math.sign(moved)
          : 0;
    const ahead = order.filter((o) => (seen[o] - d.at) * going > 1);
    const next = ahead.length
      ? ahead.reduce((a, b) => (Math.abs(seen[b] - now) < Math.abs(seen[a] - now) ? b : a))
      : order.reduce((a, b) => (Math.abs(seen[b] - d.at) < Math.abs(seen[a] - d.at) ? b : a));
    place(seen[next]);
    onDetent(next);
    // El toque que cierra un arrastre no es un clic.
    addEventListener("click", stopClick, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", stopClick, { capture: true }), 50);
  };

  return (
    <section
      ref={box}
      aria-label="Ruta y paradas"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      className="dock absolute inset-x-0 z-20 flex flex-col rounded-t-[1.6rem] bg-background"
      style={
        {
          bottom: "calc(var(--tabs) + env(safe-area-inset-bottom))",
          height: `${room}px`,
          "--seen": `${seen[detent]}px`,
        } as CSSProperties
      }
    >
      {progress !== undefined && (
        <span
          aria-hidden="true"
          className="absolute inset-x-6 top-0 h-[3px] overflow-hidden rounded-full bg-ink/12"
        >
          <span
            className="block h-full origin-left rounded-full bg-accent transition-transform duration-700 ease-ui"
            style={{ transform: `scaleX(${progress})` }}
          />
        </span>
      )}
      <div className="shrink-0 touch-none select-none">
        <button
          type="button"
          aria-label={detent === "full" ? "Bajar la lista" : "Subir la lista"}
          aria-expanded={detent === "full"}
          onClick={() => onDetent(detent === "full" ? "card" : "full")}
          className="mx-auto grid h-4 w-24 place-items-center"
        >
          <span aria-hidden="true" className="h-1 w-9 rounded-full bg-ink/25" />
        </button>
        {/* Abajo queda el mismo aire que arriba del botón. */}
        <div className="mb-3 flex h-12.5 items-center gap-2 pl-4 pr-3">{header}</div>
      </div>
      <div className="relative min-h-0 flex-1">
        <div inert={detent === "full"} className="dock-peek absolute inset-x-0 top-0 touch-pan-x">
          {peek}
        </div>
        <div
          data-scroller
          inert={detent !== "full"}
          className={cx("dock-list absolute inset-0 overflow-y-auto overscroll-contain")}
        >
          {children}
        </div>
      </div>
    </section>
  );
}

const stopClick = (e: Event) => {
  e.stopPropagation();
  e.preventDefault();
};
