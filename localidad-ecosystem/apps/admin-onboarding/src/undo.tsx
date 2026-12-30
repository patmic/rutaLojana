import { Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/** Tras quitar algo de una lista, lo de abajo sube: un segundo toque caería en eso. */
const DEAF = 700;
/** Cuánto queda a la vista "Deshacer". */
const UNDO = 9000;

/** Dice si un toque cuenta. Después de `hold()`, por un instante no cuenta ninguno. */
export function useSteady() {
  const until = useRef(0);
  return useRef({
    ok: () => Date.now() >= until.current,
    hold: () => {
      until.current = Date.now() + DEAF;
    },
  }).current;
}

interface Offer {
  text: ReactNode;
  undo: () => void;
}

/**
 * "Deshacer" por unos segundos, en vez de preguntar antes: lo que se toca cien veces al día
 * no puede pedir permiso cada vez. `bar` se pone una vez en la pantalla.
 */
export function useUndo() {
  const [offer, setOffer] = useState<Offer>();
  useEffect(() => {
    if (!offer) return;
    const timer = setTimeout(() => setOffer(undefined), UNDO);
    return () => clearTimeout(timer);
  }, [offer]);
  const show = useCallback((text: ReactNode, undo: () => void) => setOffer({ text, undo }), []);
  const hide = useCallback(() => setOffer(undefined), []);
  const bar = offer && (
    <div className="pointer-events-none fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 grid justify-items-center lg:bottom-6">
      <div
        role="status"
        className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-card bg-ink py-2 pl-5 pr-2 text-surface shadow-float"
      >
        <p className="min-w-0 flex-1 text-lg leading-tight">{offer.text}</p>
        <button
          type="button"
          onClick={() => {
            setOffer(undefined);
            offer.undo();
          }}
          className="flex min-h-14 items-center gap-2 rounded-control bg-surface px-4 text-lg font-bold text-ink active:scale-95"
        >
          <Undo2 aria-hidden="true" className="size-6" /> Deshacer
        </button>
      </div>
    </div>
  );
  return { show, hide, bar };
}
