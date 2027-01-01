import { cx } from "@localidad/design-system";
import { Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

export type PanelMode = "open" | "hidden" | "wide";

/**
 * Al ampliarlo o achicarlo, el panel se despliega hasta su nuevo tamaño. Lo anima el
 * navegador con una imagen de antes y otra de después: la página de adentro se acomoda una
 * sola vez. Donde no existe, cambia de golpe, como antes.
 */
export function changePanel(
  from: PanelMode,
  to: PanelMode,
  /** Está a la vista, aunque sea asomado. */
  visible: boolean,
  set: (m: PanelMode) => void,
) {
  // Esconderlo no le cambia el tamaño: se desliza entero, y eso lo hace SidePanel.
  const grows = visible && to !== "hidden" && (from === "wide") !== (to === "wide");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!grows || calm || !document.startViewTransition) return set(to);
  document.startViewTransition(() => flushSync(() => set(to)));
}

/** Por si el navegador nunca avisa que el panel terminó de irse. */
const GONE_MS = 2000;

function Control({
  label,
  icon: Icon,
  on,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  /** Marcado: lo que hizo sigue así, y con otro toque se deshace. */
  on?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "press grid size-11 shrink-0 place-items-center rounded-full",
        on
          ? "bg-[#f6c465] text-[#17203a] ring-2 ring-[#f6c465]/40"
          : "opacity-80 hover:bg-current/12 hover:opacity-100",
      )}
    >
      <Icon aria-hidden="true" className="size-5" />
    </button>
  );
}

/** Panel de la computadora: normal, a toda la pantalla o escondido a la izquierda. */
export function SidePanel({
  mode,
  onMode,
  onPeek,
  bare,
  header,
  children,
}: {
  mode: PanelMode;
  onMode: (m: PanelMode) => void;
  /** Se asomó o se fue: lo que flota en el mapa le deja su lugar. */
  onPeek: (on: boolean) => void;
  /** Con un negocio abierto, su página llena el panel y los botones flotan encima. */
  bare: boolean;
  header: ReactNode;
  children: ReactNode;
}) {
  // Escondido, se asoma al acercar el mouse al borde y se va al alejarlo.
  const [peek, setPeek] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hidden = mode === "hidden";
  const shown = !hidden || peek;
  // Al esconderlo desde toda la pantalla se va entero. Recién afuera toma su tamaño normal:
  // acomodar la página mientras se mueve es lo que la trababa.
  const [full, setFull] = useState(mode === "wide");
  if (mode === "wide" && !full) setFull(true);
  if (mode === "open" && full) setFull(false);
  useEffect(() => {
    if (!hidden || !full) return;
    const timer = setTimeout(() => setFull(false), GONE_MS);
    return () => clearTimeout(timer);
  }, [hidden, full]);
  useEffect(() => {
    setPeek(false);
    return () => clearTimeout(leaving.current);
  }, [mode]);
  useEffect(() => onPeek(peek), [peek]);
  const show = () => {
    clearTimeout(leaving.current);
    if (hidden && !full) setPeek(true);
  };
  return (
    <>
      {hidden && (
        <div onMouseEnter={show} className="absolute inset-y-0 left-0 z-20 flex w-4 items-center">
          <button
            type="button"
            aria-label="Mostrar el panel"
            title="Mostrar el panel"
            onClick={() => onMode("open")}
            className="press grid h-20 w-9 shrink-0 place-items-center rounded-r-xl bg-[#f6c465] text-[#17203a] shadow-float"
          >
            <PanelLeftOpen aria-hidden="true" className="size-5" />
          </button>
        </div>
      )}
      <aside
        aria-label="Panel"
        inert={!shown}
        data-full={full || undefined}
        // No se cuenta el tiempo: un equipo lento tarda más, y se achicaría a la vista.
        onTransitionEnd={(e) => {
          if (hidden && e.target === e.currentTarget && e.propertyName === "translate")
            setFull(false);
        }}
        onMouseEnter={show}
        onMouseLeave={() => {
          if (peek) leaving.current = setTimeout(() => setPeek(false), 350);
        }}
        className={cx(
          "side-panel absolute inset-y-0 left-0 z-30 flex flex-col bg-background shadow-float",
          full ? "w-full" : "w-(--panel-size)",
          !shown && "invisible -translate-x-full",
        )}
      >
        <div
          className={cx(
            "flex items-center",
            bare
              ? cx(
                  "site-controls absolute right-6 z-10 -translate-y-1/2 gap-0.5 rounded-full bg-[#17203a] text-white shadow-float *:size-10",
                  // Al centro de la barra del negocio: 56 px en el panel y 3,75rem a toda la pantalla.
                  full ? "top-[1.875rem]" : "top-[28px]",
                )
              : "gap-1 px-4 pt-3",
          )}
        >
          {!bare && (
            <div className="flex min-h-12 min-w-0 flex-1 items-center justify-between">
              {header}
            </div>
          )}
          <Control
            label={mode === "wide" ? "Volver al tamaño normal" : "Ampliar a toda la pantalla"}
            icon={mode === "wide" ? Minimize2 : Maximize2}
            onClick={() => onMode(mode === "wide" ? "open" : "wide")}
          />
          <Control
            label={hidden ? "El panel está escondido. Dejarlo fijo" : "Esconder el panel"}
            icon={hidden ? PanelLeftOpen : PanelLeftClose}
            on={hidden}
            onClick={() => onMode(hidden ? "open" : "hidden")}
          />
        </div>
        {children}
      </aside>
    </>
  );
}
