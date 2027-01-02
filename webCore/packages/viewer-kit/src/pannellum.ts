import css from "pannellum/build/pannellum.css?url";
import js from "pannellum/build/pannellum.js?url";

export interface Hotspot {
  id: string;
  pitch: number;
  yaw: number;
  type: "info";
  cssClass: string;
  createTooltipFunc: (el: HTMLElement) => void;
  scale?: boolean;
}

export interface PannellumViewer {
  addHotSpot(spot: Hotspot): PannellumViewer;
  removeHotSpot(id: string): boolean;
  mouseEventToCoords(e: MouseEvent): [pitch: number, yaw: number];
  lookAt(pitch?: number, yaw?: number, hfov?: number, animated?: number | false): PannellumViewer;
  getYaw(): number;
  startOrientation(): void;
  stopOrientation(): void;
  isOrientationActive(): boolean;
  isOrientationSupported(): boolean;
  on(event: "load" | "error" | "errorcleared", listener: () => void): PannellumViewer;
  destroy(): void;
}

declare global {
  interface Window {
    pannellum?: { viewer(el: HTMLElement, config: object): PannellumViewer };
  }
}

let loading: Promise<NonNullable<Window["pannellum"]>> | undefined;

/** Se descarga solo cuando alguien abre un recorrido. Si falla, se puede reintentar. */
export function loadPannellum() {
  loading ??= new Promise<NonNullable<Window["pannellum"]>>((resolve, reject) => {
    if (window.pannellum) return resolve(window.pannellum);
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = css;
    const script = document.createElement("script");
    script.src = js;
    script.onload = () => resolve(window.pannellum!);
    script.onerror = () => {
      script.remove();
      reject(new Error("No se pudo descargar el visor."));
    };
    document.head.append(link, script);
  }).catch((e: unknown) => {
    loading = undefined;
    throw e;
  });
  return loading;
}
