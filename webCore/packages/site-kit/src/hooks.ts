import { STALE_EVENT, type ApiClient } from "@localidad/api-sdk";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Account } from "./account";
import type { SiteSession } from "./session";

/** Vuelve a dibujar cuando cambian la cuenta o el pedido. */
export function useSession<T extends Account>(session: T) {
  useSyncExternalStore(session.subscribe, session.getVersion);
  return session;
}

export function useClient(session: SiteSession, module: string) {
  return useMemo(() => session.client(module), [session, module]);
}

/**
 * Escucha los avisos "changed" de un servicio y llama a la función más reciente. Dice si
 * está conectado; al principio, undefined.
 */
export function useLive(
  client: ApiClient,
  path: "/api/orders/stream" | "/api/reservations/stream" | "/api/loyalty/stream",
  onChange: () => void,
  enabled: unknown = true,
) {
  const callback = useRef(onChange);
  callback.current = onChange;
  const [online, setOnline] = useState<boolean>();
  // Lo que se ve puede estar viejo aunque nadie avise: el teléfono durmió la página, o el
  // servidor respondió que eso ya cambió o ya no existe.
  useEffect(() => {
    if (!enabled) return;
    const again = () => document.visibilityState === "visible" && callback.current();
    // Al volver la señal, el primer intento a veces falla: se repite un poco después.
    let later: ReturnType<typeof setTimeout>;
    const back = () => {
      again();
      clearTimeout(later);
      later = setTimeout(again, 3000);
    };
    document.addEventListener("visibilitychange", again);
    addEventListener(STALE_EVENT, again);
    addEventListener("online", back);
    return () => {
      clearTimeout(later);
      removeEventListener("online", back);
      document.removeEventListener("visibilitychange", again);
      removeEventListener(STALE_EVENT, again);
    };
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    let first = true;
    let open = true;
    const close = client.stream(
      path,
      () => callback.current(),
      (connected) => {
        // El que se acaba de cerrar no habla por el nuevo.
        if (open) setOnline(connected);
        // Al reconectar pudo perderse un aviso, o la primera consulta falló por estar sin
        // internet: se pide de nuevo.
        if (connected && !first) callback.current();
        first = false;
      },
    );
    return () => {
      open = false;
      close();
    };
  }, [client, path, enabled]);
  return online;
}
