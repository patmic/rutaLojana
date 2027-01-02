import type { Journey } from "@localidad/api-sdk";
import { read, write, type Account } from "@localidad/site-kit";
import { useEffect, useMemo, useRef, useState } from "react";

/** Cada pestaña es un equipo: así no se responde a sí misma. */
const DEVICE_KEY = "rl:equipo";
const visit = () => sessionStorage;
function thisDevice() {
  const known = read<string>(DEVICE_KEY, visit);
  if (known) return known;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(36)).join("");
  write(DEVICE_KEY, id, visit);
  return id;
}
/** Cada cuánto se mira si otro equipo avanzó, mientras se sigue una ruta. */
const EVERY_MS = 8000;

export type Progress = Pick<Journey, "route_id" | "stops" | "stop_id" | "travel" | "active">;
const signature = (p: Progress) =>
  [p.route_id, p.stops.join(), p.stop_id, p.travel, p.active].join("|");

/**
 * La ruta empezada, igual en todos los equipos de la misma cuenta. Con la ruta en marcha en dos,
 * el que avanza lleva al otro; si no está en marcha aquí, se ofrece continuarla.
 */
export function useJourney(
  account: Account,
  mine: Progress | undefined,
  apply: (j: Progress) => void,
) {
  const token = account.customer?.access_token;
  const client = useMemo(() => account.networkClient(), [account]);
  const device = useMemo(thisDevice, []);
  const [offer, setOffer] = useState<Journey>();
  const [ready, setReady] = useState(false);
  const live = useRef({ mine, apply, offer });
  live.current = { mine, apply, offer };
  /** Lo último que este equipo y la cuenta saben en común. */
  const synced = useRef("");
  const seen = useRef(0);
  const sending = useRef(0);
  /** Los cambios salen de uno en uno: así el último en llegar es el último que se hizo. */
  const line = useRef<Promise<unknown>>(Promise.resolve());

  const active = !!mine?.active;
  const now = mine && signature(mine);
  /** La empezó aquí, con su dedo, y no venía de antes ni de otro equipo. */
  const startedHere = useRef(false);
  const before = useRef<boolean>(undefined);
  if (mine && before.current !== active) {
    if (before.current === false) startedHere.current = now !== synced.current;
    before.current = active;
  }

  useEffect(() => {
    setOffer(undefined);
    setReady(false);
    synced.current = "";
    seen.current = 0;
    if (!token) return;
    let on = true;
    let first = true;
    const pull = async () => {
      if (document.visibilityState !== "visible" || sending.current) return;
      const asked = live.current.mine && signature(live.current.mine);
      const [j] = await client.get("/api/me/journey");
      if (!on || sending.current) return;
      const { mine: here } = live.current;
      // Mientras llegaba la respuesta, la persona avanzó aquí: eso vale más y ya se va a guardar.
      if (!first && here?.active && asked !== signature(here)) return;
      const time = j ? Date.parse(j.updated_at) : 0;
      if (j && time > seen.current) {
        seen.current = time;
        // Lo que quedó de otra salida no toca la que se acaba de empezar.
        const old = first && (!j.active || startedHere.current);
        if (j.device !== device && !(here?.active && old)) {
          if (here?.active && (j.active || j.route_id === here.route_id)) {
            synced.current = signature(j);
            live.current.apply(j);
          } else setOffer(j.active ? j : undefined);
        }
      }
      first = false;
      setReady(true);
    };
    const quiet = () => void pull().catch(() => {});
    quiet();
    const timer = setInterval(() => {
      const { mine: here, offer: shown } = live.current;
      if (here?.active || shown) quiet();
    }, EVERY_MS);
    document.addEventListener("visibilitychange", quiet);
    return () => {
      on = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", quiet);
    };
  }, [client, token, device]);

  // Lo que avanza aquí se guarda. Antes de eso se mira si otro equipo ya iba más adelante.
  const was = useRef(false);
  useEffect(() => {
    if (!token || !ready || !mine || !now) return;
    if (!active && !was.current) return;
    was.current = active;
    if (active) setOffer(undefined);
    if (now === synced.current) return;
    sending.current++;
    let sent = false;
    const send = () => {
      sent = true;
      synced.current = now;
      line.current = line.current
        .then(() => client.put("/api/me/journey", { ...mine, device }))
        .then(
          (j) => void (seen.current = Math.max(seen.current, Date.parse(j.updated_at))),
          // Sin señal: el siguiente cambio lo vuelve a intentar.
          () => void (synced.current = ""),
        )
        .finally(() => sending.current--);
    };
    // Pasar varias fichas seguidas es un solo cambio.
    const timer = setTimeout(send, 500);
    return () => {
      clearTimeout(timer);
      if (!sent) sending.current--;
    };
  }, [token, ready, now]);

  /** Continúa donde va ahora, y no donde iba cuando se ofreció. */
  const accept = async () => {
    const shown = live.current.offer;
    if (!shown) return;
    const last = await client.get("/api/me/journey").catch(() => []);
    const j = last[0] ?? shown;
    seen.current = Math.max(seen.current, Date.parse(j.updated_at));
    setOffer(undefined);
    synced.current = signature(j);
    live.current.apply(j);
  };
  return { offer: active ? undefined : offer, accept, dismiss: () => setOffer(undefined) };
}
