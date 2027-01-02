import { toneNow, type MapTone } from "@localidad/map-kit";
import { read, write } from "@localidad/site-kit";
import { useLayoutEffect, useState } from "react";

const KEY = "rl:tono";
const session = () => sessionStorage;

/** Empieza según la hora de Loja. Si la persona lo cambia, dura esa visita. */
export function useTone() {
  const [tone, setTone] = useState<MapTone>(() => read<MapTone>(KEY, session) ?? toneNow());
  useLayoutEffect(() => {
    document.documentElement.dataset.tone = tone;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", tone === "night" ? "#0d1526" : "#f1f3f4");
  }, [tone]);
  const toggle = () => {
    const next = tone === "day" ? "night" : "day";
    write(KEY, next, session);
    setTone(next);
  };
  return [tone, toggle] as const;
}
