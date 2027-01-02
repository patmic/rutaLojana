import { Check, Info } from "lucide-react";
import { useEffect, useState } from "react";

interface Message {
  id: number;
  text: string;
  tone: "good" | "info";
}

const EVENT = "rl:aviso";

/**
 * Aviso breve. Viaja como evento de la página porque cada microfrontend trae su
 * propia copia de este paquete y el Toaster vive en la aplicación que los carga.
 */
export function toast(text: string, tone: Message["tone"] = "good") {
  dispatchEvent(new CustomEvent(EVENT, { detail: { text, tone } }));
}

/** Cuánto se ve cada aviso, y cuánto como mínimo si ya hay otro esperando. */
const SHOWN = 3200;
const AT_LEAST = 1600;

export function Toaster() {
  const [message, setMessage] = useState<Message>();
  useEffect(() => {
    let id = 0;
    let since = 0;
    let timer: ReturnType<typeof setTimeout>;
    let queue: Omit<Message, "id">[] = [];
    const next = () => {
      clearTimeout(timer);
      const m = queue.shift();
      setMessage(m && { id: ++id, ...m });
      since = m ? Date.now() : 0;
      if (m) timer = setTimeout(next, queue.length ? AT_LEAST : SHOWN);
    };
    // Dos avisos casi a la vez: el segundo espera su turno en vez de tapar al primero.
    const show = (e: Event) => {
      queue = [...queue, (e as CustomEvent<Omit<Message, "id">>).detail].slice(-3);
      clearTimeout(timer);
      timer = setTimeout(next, since ? Math.max(0, since + AT_LEAST - Date.now()) : 0);
    };
    // Lo que se tocó ya no existe: su tarjeta desaparece, y con ella el error que mostraba.
    const gone = (e: Event) =>
      (e as CustomEvent<number>).detail === 404 &&
      toast("Eso ya no existe. Actualizamos la pantalla.", "info");
    addEventListener("rl:desfasado", gone);
    addEventListener(EVENT, show);
    return () => {
      clearTimeout(timer);
      removeEventListener("rl:desfasado", gone);
      removeEventListener(EVENT, show);
    };
  }, []);
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 top-[calc(max(0.75rem,env(safe-area-inset-top))+var(--rl-top,0px))] z-50 grid justify-items-center"
    >
      {message && (
        <p
          key={message.id}
          className="rl-toast flex max-w-md items-center gap-3 rounded-full bg-ink px-5 py-3 font-semibold text-background shadow-float"
        >
          {message.tone === "good" ? (
            <Check aria-hidden="true" className="size-5 shrink-0" />
          ) : (
            <Info aria-hidden="true" className="size-5 shrink-0" />
          )}
          {message.text}
        </p>
      )}
    </div>
  );
}
