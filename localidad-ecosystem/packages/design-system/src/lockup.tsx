import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cx } from "./controls";

interface Line {
  text: string;
  /** Lo que la primera letra se asoma a la izquierda. */
  left: number;
  /** Ancho, alto sobre la línea base y alto debajo, con letra de 100 px. */
  width: number;
  up: number;
  down: number;
}
interface Fit {
  lines: Line[];
  /** Cuánto del ancho ocupa: 1 es de borde a borde. */
  share: number;
}

const GAP = 0.13;
const MAX_LETTER = 132;
/** Una línea no puede tener la letra mucho más grande que la otra. */
const MAX_CONTRAST = 2.3;

/** Todas las formas de partir el nombre en líneas, sin cambiar el orden. */
function splits(words: string[], max = 3): string[][] {
  if (words.length === 1 || max === 1) return [[words.join(" ")]];
  return [
    [words.join(" ")],
    ...words
      .slice(1)
      .flatMap((_, i) =>
        splits(words.slice(i + 1), max - 1).map((rest) => [
          words.slice(0, i + 1).join(" "),
          ...rest,
        ]),
      ),
  ];
}

function fit(text: string, css: CSSStyleDeclaration, width: number, height: number): Fit {
  const c = document.createElement("canvas").getContext("2d")!;
  c.font = `${css.fontWeight} 100px ${css.fontFamily}`;
  // Lo mismo que hace `.lockup text` en tokens.css.
  c.letterSpacing = `${(parseFloat(css.getPropertyValue("--rl-heading-tracking")) || 0) * 70}px`;
  c.wordSpacing = "6px";
  const upper = css.textTransform === "uppercase";
  const measure = (t: string): Line => {
    const label = upper ? t.toUpperCase() : t;
    const m = c.measureText(label);
    return {
      text: label,
      left: m.actualBoundingBoxLeft,
      width: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
      up: m.actualBoundingBoxAscent,
      down: Math.max(m.actualBoundingBoxDescent, 2),
    };
  };
  let best: (Fit & { area: number }) | undefined;
  for (const option of splits(text.split(/\s+/))) {
    const lines = option.map(measure);
    const sizes = lines.map((l) => (100 * width) / l.width);
    if (Math.max(...sizes) / Math.min(...sizes) > MAX_CONTRAST) continue;
    const tall =
      lines.reduce((n, l) => n + ((l.up + l.down) * width) / l.width, 0) +
      (lines.length - 1) * GAP * Math.min(...sizes);
    const share = Math.min(1, height / tall, MAX_LETTER / Math.max(...sizes));
    // Gana la que más pantalla llena, midiendo la letra más chica: que se lea.
    const area = share * Math.min(...sizes) * (1 + lines.length * 0.12);
    if (!best || area > best.area) best = { lines, share, area };
  }
  return best ?? { lines: [measure(text)], share: 1 };
}

/**
 * El nombre compuesto como un cartel: cada línea se ajusta al mismo ancho, en la
 * letra del negocio. Un nombre corto llena la pantalla y uno largo entra completo.
 */
export function Lockup({
  text,
  height,
  as: Tag = "h1",
  className,
}: {
  text: string;
  /** Alto máximo, en píxeles, según el alto de la pantalla. */
  height: (screen: number) => number;
  as?: "h1" | "h2";
  className?: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [result, setResult] = useState<Fit>();
  useEffect(() => {
    const el = ref.current!;
    let live = true;
    let last = 0;
    const run = () => {
      const width = el.clientWidth;
      if (!width || !live) return;
      last = width;
      setResult(fit(text, getComputedStyle(el), width, height(innerHeight)));
    };
    const css = getComputedStyle(el);
    void Promise.race([
      document.fonts.load(`${css.fontWeight} 100px ${css.fontFamily}`, text).catch(() => {}),
      new Promise((done) => setTimeout(done, 1200)),
    ]).then(run);
    const size = new ResizeObserver(() => el.clientWidth !== last && last && run());
    size.observe(el);
    // Si la letra llega tarde, se vuelve a componer con ella.
    document.fonts.addEventListener("loadingdone", run);
    return () => {
      live = false;
      size.disconnect();
      document.fonts.removeEventListener("loadingdone", run);
    };
  }, [text]);

  return (
    <Tag
      ref={ref}
      aria-label={text}
      data-ready={!!result || undefined}
      className={cx("lockup", className)}
    >
      {result?.lines.map((l, i) => (
        <span
          key={l.text}
          aria-hidden="true"
          className="lockup-line"
          style={{ "--i": i, width: `${result.share * 100}%` } as CSSProperties}
        >
          <svg
            viewBox={`0 ${-l.up} ${l.width} ${l.up + l.down}`}
            className="block w-full overflow-visible"
          >
            <text x={l.left} fontSize="100" fill="currentColor">
              {l.text}
            </text>
          </svg>
        </span>
      ))}
    </Tag>
  );
}
