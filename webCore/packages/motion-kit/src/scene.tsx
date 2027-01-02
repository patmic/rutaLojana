import type { Theme } from "@localidad/api-sdk";
import { useEffect, useRef } from "react";

export type SceneKind = NonNullable<Theme["scene"]>;

interface Spark {
  x: number;
  y: number;
  r: number;
  speed: number;
  sway: number;
  phase: number;
}

/** Cuántas partículas, hacia dónde van y cómo se pintan en cada escena. */
const styles: Partial<
  Record<
    SceneKind,
    { count: number; rise: number; size: [number, number]; paint: (o: Paint) => void }
  >
> = {
  brasas: {
    count: 34,
    rise: 0.05,
    size: [0.8, 2.6],
    paint: ({ c, s, x, y, t, life }) => {
      const flicker = 0.55 + 0.45 * Math.sin(t / 160 + s.phase * 9);
      c.fillStyle = `rgba(255, ${Math.round(120 + 90 * life)}, 60, ${life * flicker})`;
      dot(c, x, y, s.r);
      c.fillStyle = `rgba(255, 110, 30, ${life * flicker * 0.18})`;
      dot(c, x, y, s.r * 4.5);
    },
  },
  vapor: {
    count: 11,
    rise: 0.018,
    size: [34, 78],
    paint: ({ c, s, x, y, life }) => {
      const g = c.createRadialGradient(x, y, 0, x, y, s.r);
      g.addColorStop(0, `rgba(255, 255, 255, ${0.13 * Math.sin(Math.PI * life)})`);
      g.addColorStop(1, "rgba(255, 255, 255, 0)");
      c.fillStyle = g;
      dot(c, x, y, s.r);
    },
  },
  noche: {
    count: 70,
    rise: 0,
    size: [0.7, 2],
    paint: ({ c, s, x, y, t }) => {
      const twinkle = 0.45 + 0.4 * Math.sin(t / 900 + s.phase * 20);
      c.fillStyle = `rgba(255, ${Math.round(205 + 40 * s.phase)}, ${Math.round(140 + 90 * s.phase)}, ${twinkle})`;
      dot(c, x, y, s.r);
    },
  },
  azucar: {
    count: 30,
    rise: -0.022,
    size: [1.6, 4],
    paint: ({ c, s, x, y, t }) => {
      c.save();
      c.translate(x, y);
      c.rotate(s.phase * 6 + t / 2600);
      c.fillStyle = `rgba(255, 255, 255, ${0.28 + 0.4 * s.phase})`;
      c.fillRect(-s.r, -s.r / 3.2, s.r * 2, s.r / 1.6);
      c.restore();
    },
  },
};

interface Paint {
  c: CanvasRenderingContext2D;
  s: Spark;
  x: number;
  y: number;
  t: number;
  life: number;
}

function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

/**
 * Ambiente de la portada: brasas que suben, vapor, luces de la ciudad o azúcar.
 * Decorativo. Se detiene fuera de pantalla, queda quieto con "reducir movimiento" y no sale en
 * la versión ligera.
 */
export function Scene({ kind, className }: { kind: SceneKind; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const style = styles[kind];
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !style || "lite" in document.documentElement.dataset) return;
    const c = canvas.getContext("2d")!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const [min, max] = style.size;
    const sparks: Spark[] = Array.from({ length: style.count }, () => ({
      x: Math.random(),
      // Las luces de la ciudad se juntan abajo, donde está el valle.
      y: style.rise === 0 ? 1 - Math.random() ** 2.2 * 0.55 : Math.random(),
      r: min + Math.random() ** 2 * (max - min),
      speed: 0.6 + Math.random() * 0.8,
      sway: 6 + Math.random() * 16,
      phase: Math.random(),
    }));
    let width = 0;
    let height = 0;
    let frame = 0;
    const draw = (t: number) => {
      c.clearRect(0, 0, width, height);
      for (const s of sparks) {
        const travel = (((s.y - (t / 1000) * style.rise * s.speed) % 1) + 1) % 1;
        const x = s.x * width + (style.rise ? Math.sin(t / 1400 + s.phase * 7) * s.sway : 0);
        style.paint({ c, s, x, y: travel * height, t, life: style.rise > 0 ? travel : 1 });
      }
    };
    const loop = (t: number) => {
      draw(t);
      frame = requestAnimationFrame(loop);
    };
    const size = new ResizeObserver(([entry]) => {
      const ratio = Math.min(devicePixelRatio, 2);
      width = entry!.contentRect.width;
      height = entry!.contentRect.height;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw(performance.now());
    });
    size.observe(canvas);
    const visible = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry!.isIntersecting && !still) frame = requestAnimationFrame(loop);
    });
    visible.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      visible.disconnect();
    };
  }, [style]);
  if (!style) return null;
  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
