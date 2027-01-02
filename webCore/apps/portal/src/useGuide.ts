import {
  bearingOf,
  cut,
  findWays,
  metersBetween,
  nearest,
  turn,
  type LngLat,
  type MapGuide,
  type Step,
  type Travel,
  type Way,
} from "@localidad/map-kit";
import { read, write } from "@localidad/site-kit";
import { useEffect, useMemo, useRef, useState } from "react";
import { metersText } from "./walk";

/** Con menos exactitud que esto no se sabe ni en qué calle está. */
const VAGUE = 150;
/** A esta distancia ya se ve el local. */
const THERE = { foot: 25, car: 40 };
/** Cuánto antes de girar se avisa en voz alta. */
const WARN = { foot: 45, car: 160 };
/** Cada cuánto se vuelve a buscar, como mucho, si se sale del camino. */
const RETRY_MS = 4000;

interface Fix {
  at: LngLat;
  accuracy: number;
  heading?: number;
}
export type Guidance =
  | { state: "looking" | "vague" | "blocked" | "far" }
  | { state: "there" }
  | {
      state: "on";
      step: Step;
      /** Metros hasta ese giro. */
      until: number;
      meters: number;
      seconds: number;
    };

/** Lo que hay que hacer, en palabras. */
export function say({ move, street, exit }: Step) {
  const by = street && ` por ${street}`;
  switch (move) {
    case "start":
      return street ? `Ve${by}` : "Sigue la línea azul";
    case "left":
      return `Gira a la izquierda${by}`;
    case "right":
      return `Gira a la derecha${by}`;
    case "slight-left":
      return `Sigue a la izquierda${by}`;
    case "slight-right":
      return `Sigue a la derecha${by}`;
    case "back":
      return `Da la vuelta${by}`;
    case "round":
      return `En el redondel, toma la salida ${exit ?? 1}${by}`;
    case "arrive":
      return "Ya casi llegas";
  }
}

/**
 * Guía a la persona desde donde está hasta la parada. La ubicación se usa aquí mismo para buscar
 * el camino: no se envía ni se guarda.
 */
export function useGuide(target: { id: string; name: string; at: LngLat } | undefined, by: Travel) {
  const [fix, setFix] = useState<Fix>();
  const [blocked, setBlocked] = useState(false);
  const [turnNo, setTurnNo] = useState(0);
  const [found, setFound] = useState<{ key: string; way: Way | null }>();
  const on = !!target;

  useEffect(() => {
    if (!on) return;
    setBlocked(false);
    if (!navigator.geolocation) return setBlocked(true);
    const id = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setBlocked(false);
        setFix((was) => {
          const at: LngLat = [coords.longitude, coords.latitude];
          const moved = was ? metersBetween(was.at, at) : 0;
          // Quieta, la ubicación tiembla unos metros: eso no es caminar.
          if (was && moved < 2 && Math.abs(was.accuracy - coords.accuracy) < 20) return was;
          const sure = (coords.speed ?? 0) > 0.7 && coords.heading !== null;
          const raw = sure ? coords.heading! : moved > 6 ? bearingOf(was!.at, at) : undefined;
          const heading =
            raw === undefined || Number.isNaN(raw)
              ? was?.heading
              : was?.heading === undefined
                ? raw
                : (was.heading + turn(was.heading, raw) * 0.6 + 360) % 360;
          return { at, accuracy: coords.accuracy, heading };
        });
      },
      (e) => {
        // Sin señal por un momento se sigue con lo último; sin permiso, no hay guía.
        if (e.code === e.PERMISSION_DENIED) setBlocked(true);
        else setFix((was) => was ?? { at: [0, 0], accuracy: Infinity });
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 2000 },
    );
    return () => {
      navigator.geolocation.clearWatch(id);
      setFix(undefined);
      setFound(undefined);
    };
  }, [on, turnNo]);

  const key = target && `${target.id}:${target.at.join()}:${by}`;
  const good = fix && fix.accuracy <= VAGUE ? fix : undefined;
  const way = found && found.key === key ? found.way : undefined;
  const here = useMemo(
    () => (way && good ? nearest(way.line, good.at) : undefined),
    [way, good?.at],
  );
  const lost = !!here && !!good && here.away > Math.max(35, good.accuracy * 1.2);

  // Se busca el camino al empezar, al cambiar de parada o de modo, y al salirse de él.
  const asked = useRef({ key: "", time: 0 });
  useEffect(() => {
    if (!target || !key || !good) return;
    const now = Date.now();
    const again = way === undefined ? asked.current.key === key : !lost && way !== null;
    if (again || (asked.current.key === key && now - asked.current.time < RETRY_MS)) return;
    asked.current = { key, time: now };
    const mine = asked.current;
    findWays([[good.at, target.at]], by, good.heading).then(
      ([next]) => mine === asked.current && setFound({ key, way: next ?? null }),
      // Sin señal para traer las calles: se reintenta con la siguiente posición.
      () => mine === asked.current && (asked.current = { key: "", time: 0 }),
    );
  }, [key, good, lost, way]);

  // Al llegar, queda en "llegaste" hasta pasar a otra parada, aunque la ubicación tiemble.
  const [reached, setReached] = useState<string>();
  const close = !!target && !!good && metersBetween(good.at, target.at) < THERE[by];
  useEffect(() => {
    if (close) setReached(key);
  }, [close, key]);
  const there = on && (close || reached === key);

  const guidance = useMemo((): Guidance | undefined => {
    if (!on) return;
    if (blocked) return { state: "blocked" };
    if (there) return { state: "there" };
    if (!fix) return { state: "looking" };
    if (!good) return { state: "vague" };
    if (way === null) return { state: "far" };
    if (!way || !here) return { state: "looking" };
    const left = Math.max(0, way.meters - here.along);
    const step =
      way.steps.find((s) => s.move !== "start" && s.at > here.along + 4) ?? way.steps.at(-1)!;
    return {
      state: "on",
      step,
      until: Math.max(0, step.at - here.along),
      meters: left,
      seconds: way.seconds * (left / way.meters),
    };
  }, [on, blocked, there, fix, good, way, here]);

  const map = useMemo((): MapGuide | undefined => {
    if (!on || !good || way === null) return;
    return {
      me: good.at,
      heading: good.heading,
      line: way && here && !there ? cut(way.line, here.along, way.meters) : [],
    };
  }, [on, good, way, here, there]);

  const [voice, setVoice] = useVoice(guidance, target, by, key);
  useAwake(on && !blocked);
  return { guidance, map, voice, setVoice, retry: () => setTurnNo((n) => n + 1) };
}

const VOICE = "rl:voz";
/** Las indicaciones en voz alta: en vehículo no hay que mirar la pantalla. */
function useVoice(
  g: Guidance | undefined,
  target: { name: string } | undefined,
  by: Travel,
  key = "",
) {
  const [on, setOn] = useState(() => read<boolean>(VOICE) ?? false);
  const can = typeof speechSynthesis !== "undefined";
  const said = useRef("");
  const speak = (text: string) => {
    speechSynthesis.cancel();
    const words = new SpeechSynthesisUtterance(text);
    words.lang = "es-EC";
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("es"));
    words.voice = voices.find((v) => !/ES$/i.test(v.lang)) ?? voices[0] ?? null;
    speechSynthesis.speak(words);
  };
  useEffect(() => {
    if (!on || !can || !g) return;
    const near = g.state === "on" && g.until < WARN[by];
    const id =
      g.state === "there"
        ? `${key}:llegó`
        : near && g.step.move !== "arrive"
          ? `${key}:${g.step.move}:${g.step.street}:${Math.round(g.step.at - g.until)}`
          : "";
    // El mismo giro se anuncia una sola vez: se reconoce por su calle y su sentido.
    const same = id.replace(/:\d+$/, "");
    if (!id || same === said.current) return;
    said.current = same;
    if (g.state === "there") speak(`Llegaste a ${target?.name ?? "la parada"}`);
    else if (g.state === "on") speak(`En ${spoken(g.until)}, ${say(g.step)}`);
  }, [g, on]);
  useEffect(() => () => void (can && speechSynthesis.cancel()), []);
  const choose = (next: boolean) => {
    setOn(next);
    write(VOICE, next);
    if (!can) return;
    // Dentro del toque: es lo que le da permiso de hablar en el celular.
    if (next) speak("Te avisaré cada giro");
    else speechSynthesis.cancel();
  };
  return [can ? on : undefined, choose] as const;
}
const spoken = (m: number) => metersText(m).replace(" km", " kilómetros").replace(" m", " metros");

/** La pantalla no se apaga mientras se guía. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let live = true;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (l) => (live ? (lock = l) : void l.release()),
        () => {},
      );
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, [on]);
}
