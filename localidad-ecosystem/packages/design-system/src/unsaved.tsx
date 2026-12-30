import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "./controls";

/** Hojas abiertas con algo escrito que todavía no se guarda. */
export const unsaved = new Set<object>();

/** Escribir en un buscador, o en algo marcado como libre, no es trabajo que se pierda. */
export const isWork = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement &&
  !(target instanceof HTMLInputElement && target.type === "search") &&
  !target.closest("[data-free]");

/** Pregunta corta, encima de lo que esté abierto. Tocar fuera es "no". */
export function Confirm({
  open,
  title,
  yes,
  no,
  onYes,
  onNo,
  children,
}: {
  open: boolean;
  title: string;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onNo();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === ref.current) onNo();
      }}
      className="rl-confirm m-auto w-[min(24rem,calc(100vw-2rem))] rounded-card bg-surface p-0 text-ink"
    >
      {open && (
        <div className="grid gap-4 p-5">
          <div>
            <h2 className="text-xl font-bold leading-tight">{title}</h2>
            {children && <p className="mt-1">{children}</p>}
          </div>
          <div className="grid gap-2">
            <Button safe onClick={onNo}>
              {no}
            </Button>
            <Button safe variant="ghost" onClick={onYes}>
              {yes}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}

interface NavigateEvent extends Event {
  navigationType: string;
  hashChange: boolean;
  destination: { url: string };
}

/**
 * Cuida los formularios de una página completa: si hay algo sin guardar, cambiar de sección,
 * volver atrás o cerrar la pestaña primero pregunta. Vale para cualquier <form>, sin que
 * cada uno tenga que avisar.
 */
export function LeaveGuard() {
  const forms = useRef(new Set<HTMLFormElement>());
  const [to, setTo] = useState<string>();
  useEffect(() => {
    const dirty = () => {
      for (const f of forms.current) if (!f.isConnected) forms.current.delete(f);
      return forms.current.size + unsaved.size > 0;
    };
    const mark = (e: Event) => {
      if (!isWork(e.target) || e.target.closest("dialog")) return;
      const form = e.target.closest("form");
      if (form) forms.current.add(form);
    };
    const saved = (e: Event) => forms.current.delete(e.target as HTMLFormElement);
    const click = (e: MouseEvent) => {
      const href = (e.target as Element).closest?.("a[href^='#']")?.getAttribute("href");
      if (!href || href === location.hash || !dirty()) return;
      e.preventDefault();
      e.stopPropagation();
      setTo(href);
    };
    // El botón "atrás" del celular, donde el navegador deja detenerlo.
    const back = (e: Event) => {
      const n = e as NavigateEvent;
      if (n.navigationType !== "traverse" || !n.hashChange || !n.cancelable || !dirty()) return;
      n.preventDefault();
      setTo(new URL(n.destination.url).hash || "#/");
    };
    const unload = (e: BeforeUnloadEvent) => dirty() && e.preventDefault();
    const { navigation } = window as unknown as { navigation?: EventTarget };
    document.addEventListener("input", mark, true);
    document.addEventListener("change", mark, true);
    document.addEventListener("submit", saved, true);
    document.addEventListener("click", click, true);
    navigation?.addEventListener("navigate", back);
    addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("input", mark, true);
      document.removeEventListener("change", mark, true);
      document.removeEventListener("submit", saved, true);
      document.removeEventListener("click", click, true);
      navigation?.removeEventListener("navigate", back);
      removeEventListener("beforeunload", unload);
    };
  }, []);
  return (
    <Confirm
      open={!!to}
      title="¿Salir sin guardar?"
      no="Seguir aquí"
      yes="Salir sin guardar"
      onNo={() => setTo(undefined)}
      onYes={() => {
        forms.current.clear();
        unsaved.clear();
        setTo(undefined);
        location.hash = to!;
      }}
    >
      Lo que cambiaste en esta pantalla se pierde.
    </Confirm>
  );
}
