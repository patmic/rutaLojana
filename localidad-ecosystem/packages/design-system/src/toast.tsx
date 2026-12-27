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

export function Toaster() {
  const [message, setMessage] = useState<Message>();
  useEffect(() => {
    let id = 0;
    let timer: ReturnType<typeof setTimeout>;
    const show = (e: Event) => {
      const { text, tone } = (e as CustomEvent<Omit<Message, "id">>).detail;
      clearTimeout(timer);
      setMessage({ id: ++id, text, tone });
      timer = setTimeout(() => setMessage(undefined), 3200);
    };
    addEventListener(EVENT, show);
    return () => {
      clearTimeout(timer);
      removeEventListener(EVENT, show);
    };
  }, []);
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-50 grid justify-items-center"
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
