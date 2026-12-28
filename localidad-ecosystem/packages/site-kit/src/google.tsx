import { useEffect, useRef, useState } from "react";

type Credential = { credential: string };
type GoogleId = {
  initialize(config: { client_id: string; callback: (c: Credential) => void }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleId } };
  }
}

/** Datos del token que sirven para llenar el formulario. Los comprueba el servidor. */
export function googleProfile(credential: string): { email: string; name: string } {
  try {
    const body = credential.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    const { email = "", name = "" } = JSON.parse(new TextDecoder().decode(bytes));
    return { email, name };
  } catch {
    return { email: "", name: "" };
  }
}

/** Google no permite entrar desde el navegador interno de otras apps. */
const insideAnotherApp = () =>
  /FBAN|FBAV|Instagram|musical_ly|TikTok|Line\/|; wv\)/.test(navigator.userAgent);

// Google admite una sola configuración por página: se hace una vez y el botón que
// esté a la vista recibe la respuesta.
let onCredential: ((credential: string) => void) | undefined;
let ready: Promise<GoogleId> | undefined;

function load(clientId: string) {
  ready ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client?hl=es";
    script.async = true;
    script.onload = () => {
      const id = window.google?.accounts?.id;
      if (!id) return reject(new Error("Google no respondió"));
      id.initialize({ client_id: clientId, callback: (c) => onCredential?.(c.credential) });
      resolve(id);
    };
    script.onerror = () => reject(new Error("Google no respondió"));
    document.head.append(script);
  }).catch((e) => {
    ready = undefined;
    throw e;
  });
  return ready;
}

/**
 * Botón oficial de Google y el separador con el correo. Si está apagado o no
 * carga, no se ve nada y quedan correo y contraseña.
 */
export function GoogleButton({
  getClientId,
  onSignIn,
}: {
  getClientId: () => Promise<string>;
  onSignIn: (credential: string) => void;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(true);
  const handler = useRef(onSignIn);
  useEffect(() => {
    handler.current = onSignIn;
  });

  useEffect(() => {
    let alive = true;
    const receive = (credential: string) => handler.current(credential);
    const start = async () => {
      if (insideAnotherApp()) return setShown(false);
      try {
        const clientId = await getClientId();
        if (!alive) return;
        if (!clientId) return setShown(false);
        const id = await load(clientId);
        if (!alive || !slot.current) return;
        onCredential = receive;
        id.renderButton(slot.current, {
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          locale: "es",
          width: Math.min(400, Math.floor(slot.current.clientWidth)),
        });
      } catch {
        if (alive) setShown(false);
      }
    };
    void start();
    return () => {
      alive = false;
      if (onCredential === receive) onCredential = undefined;
    };
    // Una vez por apertura de la hoja.
  }, []);

  if (!shown) return null;
  return (
    <>
      <div ref={slot} className="flex min-h-11 justify-center" style={{ colorScheme: "light" }} />
      <div className="flex items-center gap-3 text-sm text-muted" aria-hidden>
        <span className="h-px flex-1 bg-line" />o con tu correo
        <span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}
