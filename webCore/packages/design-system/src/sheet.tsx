import { X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { cx } from "./controls";
import { Confirm, isWork, unsaved } from "./unsaved";

const EXIT_MS = 220;

const SheetWork = createContext({ touch: () => {}, saved: () => {} });
/**
 * Para lo que no se escribe en una casilla: avisa que hay algo que se perdería al salir, o
 * que ya quedó guardado.
 */
export const useSheet = () => useContext(SheetWork);

/**
 * Hoja inferior en celular y ventana centrada en pantallas anchas. Se cierra con
 * la X, tocando fuera, con Escape o arrastrando la cabecera hacia abajo. Si adentro hay
 * algo escrito, por cualquiera de esos caminos primero pregunta.
 */
export function Sheet({
  open,
  title,
  onClose,
  wide,
  autosave,
  leave = "Lo que hiciste aquí se pierde.",
  onOutside,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  wide?: boolean;
  /** Cada cambio se guarda al hacerlo: nunca hay nada que perder. */
  autosave?: boolean;
  /** Qué se pierde al salir sin terminar. */
  leave?: string;
  /** Qué hacer si se sale sin tocar la X: fuera, con "atrás" o arrastrando. Si falta, se cierra. */
  onOutside?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Mientras sale, la hoja conserva lo que mostraba.
  const last = useRef({ title, children });
  if (open) last.current = { title, children };
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  const [asking, setAsking] = useState(false);
  const isOpen = useRef(open);
  isOpen.current = open;
  const saved = useCallback(() => void unsaved.delete(ref), []);
  const touch = useCallback(() => void (isOpen.current && unsaved.add(ref)), []);
  const work = useMemo(() => ({ touch, saved }), [touch, saved]);
  // Una hoja abierta dentro de otra cuida lo suyo.
  const mine = (e: SyntheticEvent) =>
    !autosave && isWork(e.target) && e.target.closest("dialog.rl-sheet") === ref.current;
  const close = () => (unsaved.has(ref) ? setAsking(true) : onClose());
  const slip = () => (onOutside && !unsaved.has(ref) ? onOutside() : close());
  /** El toque empezó afuera. Soltar afuera después de seleccionar un texto no es salir. */
  const outside = useRef(false);

  useEffect(() => {
    const dialog = ref.current!;
    if (open) {
      dialog.style.transform = "";
      if (!dialog.open) dialog.showModal();
      return saved;
    }
    setAsking(false);
    if (dialog.open) dialog.close();
    const timer = setTimeout(() => setMounted(false), EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        if (e.target !== ref.current) return;
        e.preventDefault();
        slip();
      }}
      // En Android, un segundo "atrás" la cierra aunque se haya pedido esperar.
      onClose={(e) => {
        if (e.target !== ref.current || !open) return;
        if (unsaved.has(ref)) {
          ref.current.showModal();
          setAsking(true);
        } else onClose();
      }}
      onPointerDown={(e) => (outside.current = e.target === ref.current)}
      onClick={(e) => e.target === ref.current && outside.current && slip()}
      onInput={(e) => mine(e) && touch()}
      onChange={(e) => mine(e) && touch()}
      onSubmit={(e) => (e.target as Element).closest("dialog.rl-sheet") === ref.current && saved()}
      className={cx(
        "rl-sheet m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl bg-surface p-0 text-ink sm:m-auto sm:rounded-card",
        wide ? "sm:max-w-3xl" : "sm:max-w-lg",
      )}
    >
      {mounted && (
        <div className="px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DragHandle sheet={ref} onClose={slip}>
            <h2 id={titleId} className="py-1.5 text-2xl font-bold leading-tight">
              {last.current.title}
            </h2>
            <button
              type="button"
              aria-label="Cerrar"
              onClick={close}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-ink/5 transition-transform duration-150 ease-ui active:scale-95"
            >
              <X aria-hidden="true" />
            </button>
          </DragHandle>
          <SheetWork value={work}>{last.current.children}</SheetWork>
        </div>
      )}
      <Confirm
        open={asking && open}
        title="¿Salir sin terminar?"
        no="Seguir aquí"
        yes="Sí, salir"
        onNo={() => setAsking(false)}
        onYes={() => {
          saved();
          setAsking(false);
          onClose();
        }}
      >
        {leave}
      </Confirm>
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
