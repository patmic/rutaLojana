import { useEffect, useRef, useState } from "react";
import "./viewer.css";

/** Plato en 3D: se gira con el dedo y, si el celular puede, se ve sobre la mesa. */
export function Model3D({ src, alt, poster }: { src: string; alt: string; poster?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let cancelled = false;
    const el = document.createElement("model-viewer");
    const attributes: Record<string, string> = {
      src,
      alt,
      ar: "",
      "ar-modes": "webxr scene-viewer quick-look",
      "camera-controls": "",
      "touch-action": "pan-y",
      "shadow-intensity": "1",
      "shadow-softness": "0.9",
      exposure: "1.05",
      "camera-orbit": "25deg 68deg auto",
      "interaction-prompt": "auto",
      loading: "eager",
    };
    for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) el.setAttribute("auto-rotate", "");
    if (poster) el.setAttribute("poster", poster);
    const ar = document.createElement("button");
    ar.slot = "ar-button";
    ar.className = "rl-model-ar";
    ar.textContent = "Ver sobre mi mesa";
    el.append(ar);
    el.addEventListener("load", () => setState("ready"));
    el.addEventListener("error", () => setState("failed"));
    import("@google/model-viewer").then(
      () => {
        if (!cancelled) box.current?.append(el);
      },
      () => {
        if (!cancelled) setState("failed");
      },
    );
    return () => {
      cancelled = true;
      el.remove();
    };
  }, [src, alt, poster]);

  return (
    <div className="rl-model" aria-busy={state === "loading"}>
      <div ref={box} className="contents" />
      {state !== "ready" && (
        <p className="rl-pano-note" role="status">
          {state === "loading" ? "Preparando el plato en 3D…" : "No se pudo abrir el modelo en 3D."}
        </p>
      )}
    </div>
  );
}
