import type { Theme } from "@localidad/api-sdk";

type Preset = Theme["motion"]["preset"];

/** Carácter de cada plantilla: recorrido, curva y ritmo entre elementos. */
export const presets: Record<
  Preset,
  { distance: number; ease: [number, number, number, number]; stagger: number }
> = {
  suave: { distance: 18, ease: [0.22, 1, 0.36, 1], stagger: 0.06 },
  energico: { distance: 32, ease: [0.16, 1, 0.3, 1], stagger: 0.04 },
  sutil: { distance: 8, ease: [0.33, 1, 0.68, 1], stagger: 0.08 },
};

export type MotionSettings = Pick<Theme["motion"], "preset" | "durationMs">;

export const defaultMotion: MotionSettings = { preset: "suave", durationMs: 450 };
