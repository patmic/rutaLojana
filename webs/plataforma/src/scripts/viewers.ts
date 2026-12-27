/** The two viewers, fetched only when someone is about to use them: the web and the panel share them. */
export interface Scene { src: string; yaw: number; haov?: number; vaov?: number }
export interface Viewer {
  loadScene(id: string): void;
  startOrientation(): void;
  stopOrientation(): void;
  isOrientationSupported(): boolean;
  isOrientationActive(): boolean;
  getYaw(): number;
  destroy(): void;
  on(ev: string, cb: (...a: unknown[]) => void): void;
}
declare global { interface Window { pannellum?: { viewer(el: HTMLElement, cfg: unknown): Viewer } } }

const PANNELLUM = 'https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build/pannellum';
const MODEL_VIEWER = 'https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js';

const script = (src: string, type = '') => new Promise<void>((resolve, reject) => {
  const s = document.createElement('script');
  s.type = type;
  s.src = src;
  s.onload = () => resolve();
  s.onerror = () => { s.remove(); reject(new Error(src)); };
  document.head.append(s);
});

/** Remembers a load that worked; one that failed can be tried again. */
const once = (work: () => Promise<void>) => {
  let done: Promise<void> | undefined;
  return () => (done ??= work().catch((e) => { done = undefined; throw e; }));
};

export const loadPannellum = once(() => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `${PANNELLUM}.css`;
  document.head.append(link);
  return script(`${PANNELLUM}.js`);
});
export const loadModelViewer = once(() => script(MODEL_VIEWER, 'module'));

/** One place for Pannellum. A phone panorama covers part of the turn: the view stops at its edges. */
export function panorama(s: Scene) {
  const base = { type: 'equirectangular', panorama: s.src, yaw: s.yaw };
  if (!s.haov || !s.vaov) return { ...base, hfov: 100, pitch: -8 };
  const turn = s.haov < 360 ? { minYaw: -s.haov / 2, maxYaw: s.haov / 2 } : {};
  return { ...base, ...turn, haov: s.haov, vaov: s.vaov, minPitch: -s.vaov / 2, maxPitch: s.vaov / 2, hfov: 80, pitch: 0, avoidShowingBackground: true };
}
