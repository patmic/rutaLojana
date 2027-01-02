import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

/** Desde dónde se abre: la cápsula, o el pie de la página si no hay ninguna. */
function origin() {
  const pill = document.querySelector(".order-pill")?.getBoundingClientRect();
  if (!pill?.width) return "calc(100% - 4.5rem) 30% 1rem 30% round 2rem";
  const { top, left, right, bottom } = pill;
  return [top, innerWidth - right, innerHeight - bottom, left]
    .map((n) => `${Math.max(0, n)}px`)
    .join(" ")
    .concat(" round 2rem");
}

/**
 * El pedido, encima de la página. Sale de la cápsula que se tocó y vuelve a ella, y lo que
 * había detrás queda en su sitio. Se monta antes de abrirlo: al tocar ya está listo.
 */
export function OrderLayer({
  open,
  title,
  room,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  /** Espacio que ocupan arriba a la derecha los botones del panel. */
  room: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const started = useRef(false);

  useLayoutEffect(() => {
    const el = layer.current!;
    const first = !started.current;
    started.current = true;
    if (open) {
      scroller.current!.scrollTop = 0;
      // Si se estaba cerrando, da la vuelta desde donde va.
      const moving = el.getAnimations().length > 0;
      if (!first && !moving) {
        el.dataset.state = "closed";
        el.style.setProperty("--from", origin());
        void el.offsetWidth;
      }
      el.dataset.state = first ? "ready" : "open";
    } else if (first) el.dataset.state = "closed";
    else if (el.dataset.state !== "closed") {
      el.style.setProperty("--from", origin());
      if (el.dataset.state === "ready") {
        el.dataset.state = "open";
        void el.offsetWidth;
      }
      el.dataset.state = "closing";
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    close.current!.focus({ preventScroll: true });
    // Una hoja abierta encima se cierra primero.
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && !document.querySelector("dialog[open]") && onClose();
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      before?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <div
      ref={layer}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      inert={!open}
      className="order-layer fixed inset-0 z-40 bg-background"
    >
      <div
        ref={scroller}
        data-scroll
        className="order-body h-full overflow-y-auto overscroll-contain"
      >
        <header
          className="sticky top-0 z-10 flex h-(--shell-header) items-center gap-2 border-b border-line bg-background px-2"
          style={{ paddingRight: room ? `${room}px` : undefined }}
        >
          <button
            ref={close}
            type="button"
            aria-label="Cerrar el pedido"
            onClick={onClose}
            className="press grid size-11 shrink-0 place-items-center rounded-full bg-ink/5"
          >
            <X aria-hidden="true" className="size-6" />
          </button>
          <h2 className="truncate font-heading text-[1.6rem] leading-[1.1]">{title}</h2>
        </header>
        <div className="mx-auto min-h-full max-w-3xl px-4 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-5">
          {children}
        </div>
      </div>
      <span
        aria-hidden="true"
        className="order-cover pointer-events-none absolute inset-0 bg-primary"
      />
    </div>
  );
}
