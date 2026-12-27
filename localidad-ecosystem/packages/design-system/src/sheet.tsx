import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cx } from "./controls";

const EXIT_MS = 220;

/**
 * Hoja inferior en celular y ventana centrada en pantallas anchas. Se cierra con
 * la X, tocando fuera, con Escape o arrastrando la cabecera hacia abajo.
 */
export function Sheet({
  open,
  title,
  onClose,
  wide,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Mientras sale, la hoja conserva lo que mostraba.
  const last = useRef({ title, children });
  if (open) last.current = { title, children };
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    const dialog = ref.current!;
    if (open) {
      dialog.style.transform = "";
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (dialog.open) dialog.close();
    const timer = setTimeout(() => setMounted(false), EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx(
        "rl-sheet m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl bg-surface p-0 text-ink sm:m-auto sm:rounded-card",
        wide ? "sm:max-w-3xl" : "sm:max-w-lg",
      )}
    >
      {mounted && (
        <div className="px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DragHandle sheet={ref} onClose={onClose}>
            <h2 id={titleId} className="py-1.5 text-2xl font-bold leading-tight">
              {last.current.title}
            </h2>
            <button
              type="button"
              aria-label="Cerrar"
              onClick={onClose}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-ink/5 transition-transform duration-150 ease-ui active:scale-95"
            >
              <X aria-hidden="true" />
            </button>
          </DragHandle>
          {last.current.children}
        </div>
      )}
    </dialog>
  );
}

function DragHandle({
  sheet,
  onClose,
  children,
}: {
  sheet: React.RefObject<HTMLDialogElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const drag = useRef<{ id: number; y: number; at: number } | null>(null);
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const y = e.clientY - d.y;
    // Hacia arriba cede poco: se siente el tope, no una pared.
    sheet.current!.style.transform = `translateY(${y > 0 ? y : y / 8}px)`;
  };
  const end = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const el = sheet.current!;
    const y = e.clientY - d.y;
    el.style.transition = "";
    if (y > el.offsetHeight / 3 || (y > 24 && y / (performance.now() - d.at) > 0.5)) onClose();
    el.style.transform = "";
  };
  return (
    <div
      className="sticky top-0 z-10 -mx-4 mb-3 touch-none bg-surface px-4 pt-2 sm:touch-auto sm:pt-4"
      onPointerDown={(e) => {
        if (drag.current || innerWidth >= 640 || (e.target as Element).closest("button")) return;
        drag.current = { id: e.pointerId, y: e.clientY, at: performance.now() };
        e.currentTarget.setPointerCapture(e.pointerId);
        sheet.current!.style.transition = "none";
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span
        aria-hidden="true"
        className="mx-auto mb-1 block h-1.5 w-11 rounded-full bg-ink/15 sm:hidden"
      />
      <div className="flex items-start justify-between gap-3">{children}</div>
    </div>
  );
}
