import { cx } from "@localidad/design-system";
import {
  ChevronRight,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export type PanelMode = "open" | "hidden" | "wide";

function Control({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="press grid size-11 shrink-0 place-items-center rounded-full opacity-80 hover:bg-current/12 hover:opacity-100"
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
  useEffect(() => {
    setPeek(false);
    return () => clearTimeout(leaving.current);
  }, [mode]);
  useEffect(() => onPeek(peek), [peek]);
  const show = () => {
    clearTimeout(leaving.current);
    if (hidden) setPeek(true);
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
            className="grid h-20 w-7 shrink-0 place-items-center rounded-r-xl bg-surface shadow-float"
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
      )}
      <aside
        aria-label="Panel"
        inert={!shown}
        onMouseEnter={show}
        onMouseLeave={() => {
          if (peek) leaving.current = setTimeout(() => setPeek(false), 350);
        }}
        className={cx(
          "side-panel absolute inset-y-0 left-0 z-30 flex flex-col bg-background shadow-float",
          mode === "wide" ? "w-full" : "w-(--panel-size)",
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
                  mode === "wide" ? "top-[1.875rem]" : "top-[28px]",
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
            label={hidden ? "Dejar abierto el panel" : "Esconder el panel"}
            icon={hidden ? PanelLeftOpen : PanelLeftClose}
            onClick={() => onMode(hidden ? "open" : "hidden")}
          />
        </div>
        {children}
      </aside>
    </>
  );
}
