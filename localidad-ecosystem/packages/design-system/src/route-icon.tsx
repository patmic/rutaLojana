import type { CSSProperties, ReactNode } from "react";
import { cx } from "./controls";

/** Un dibujo y un color por ruta. Una ruta nueva usa el de recambio hasta tener el suyo. */
const routes: Record<string, { color: string; art: ReactNode }> = {
  // Grano de café tostado: el óvalo y su surco.
  cafe: {
    color: "#6f3f22",
    art: (
      <>
        <ellipse
          cx="12"
          cy="12"
          rx="7.2"
          ry="9.6"
          transform="rotate(35 12 12)"
          fill="currentColor"
        />
        <path
          d="M17.2 4.8C10.5 7 14.9 12.4 12 14.6S8.2 16.8 6.8 19.2"
          fill="none"
          stroke="#fff"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </>
    ),
  },
  // Norte: la aguja de la brújula.
  norte: {
    color: "#1d5f8a",
    art: <path d="M12 2.5 18.5 20 12 16.2 5.5 20Z" fill="currentColor" />,
  },
  // Sur: el sol sobre el valle.
  sur: {
    color: "#a8550f",
    art: (
      <>
        <circle cx="12" cy="12" r="4.8" fill="currentColor" />
        <path
          d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </>
    ),
  },
  // Miradores: los cerros.
  miradores: {
    color: "#2f6b3f",
    art: <path d="M2 19 9 6.5l4 7 2.5-3.8L22 19Z" fill="currentColor" />,
  },
  // Centro: la torre de la Puerta de la Ciudad.
  centro: {
    color: "#8a2f4a",
    art: (
      <path d="M4 21V10h3V7h2V5h2V2h2v3h2v2h2v3h3v11h-6v-4a2 2 0 0 0-4 0v4Z" fill="currentColor" />
    ),
  },
  // Brasa: la llama.
  brasa: {
    color: "#b4321f",
    art: (
      <path
        d="M12.5 2c.8 4.2 6 6.3 6 12a6.5 6.5 0 0 1-13 0c0-2.6 1.3-4.6 2.8-5.8.1 1.8.9 3 2.2 3.4C9.6 8 10.6 4.4 12.5 2Z"
        fill="currentColor"
      />
    ),
  },
  // La ruta que arma la persona.
  "mi-ruta": {
    color: "#5b3f99",
    art: (
      <path
        d="M12 20.5C5 15.8 3 12.6 3 9.3A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 9 2.3c0 3.3-2 6.5-9 11.2Z"
        fill="currentColor"
      />
    ),
  },
};

const other = {
  color: "#3d4a63",
  art: (
    <path
      d="M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7Zm0 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"
      fill="currentColor"
      fillRule="evenodd"
    />
  ),
};

/** El dibujo solo, en el color del texto. */
export function RouteIcon({ route, className }: { route: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      {(routes[route] ?? other).art}
    </svg>
  );
}

/** Insignia de la ruta: a color cuando ya se visitó el lugar, opaca mientras no. */
export function RouteBadge({
  route,
  visited,
  className,
}: {
  route: string;
  visited: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-visited={visited}
      className={cx(
        "grid size-7 shrink-0 place-items-center rounded-full bg-white p-1 shadow-sm ring-1 ring-black/15 data-[visited=false]:opacity-45 data-[visited=false]:grayscale",
        className,
      )}
      style={{ color: (routes[route] ?? other).color } as CSSProperties}
    >
      <RouteIcon route={route} className="size-full" />
    </span>
  );
}
