import { useSyncExternalStore } from "react";

let audio: AudioContext | undefined;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

/** Los navegadores solo dejan sonar después de un toque en la página. */
export function unlockSound() {
  if (!audio) {
    audio = new AudioContext();
    audio.onstatechange = changed;
  }
  void audio.resume().then(changed);
}
// Con "click" y no al apoyar el dedo: el aviso de arriba desaparece, la pantalla sube, y ese
// primer toque caería en otro botón.
addEventListener("click", unlockSound, { once: true, capture: true });

/** ¿Se oirá el próximo aviso? En una tableta que se reinició sola, todavía no. */
export const useSoundReady = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => audio?.state === "running",
  );

export type Tune = "new" | "ready" | "call" | "cancelled";

/** Cada aviso se distingue de oído, sin mirar la pantalla. [frecuencia, segundo] */
const tunes: Record<Tune, [number, number][]> = {
  new: [
    [880, 0],
    [1318, 0.18],
  ],
  ready: [
    [1046, 0],
    [1318, 0.14],
    [1568, 0.28],
  ],
  call: [
    [988, 0],
    [988, 0.22],
    [988, 0.7],
    [988, 0.92],
  ],
  cancelled: [
    [587, 0],
    [392, 0.26],
  ],
};

export function ring(tune: Tune) {
  if (!audio) return;
  void audio.resume();
  const start = audio.currentTime;
  for (const [frequency, after] of tunes[tune]) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const at = start + after;
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.3, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.7);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.75);
  }
}
