import { cx } from "./controls";

/**
 * Cada ruta tiene tres dibujos en route-icons/: visitado, y sin visitar para el mapa de noche y el de
 * día. Una ruta nueva usa «otra» hasta tener los suyos.
 */
const routes = new Set(["brasa", "cafe", "centro", "miradores", "mi-ruta", "norte", "sur"]);

type Tone = "day" | "night";
const icon = (route: string, visited: boolean, tone: Tone = "night") => {
  const name = `${routes.has(route) ? route : "otra"}-${visited ? "visitado" : tone === "day" ? "base-dia" : "base"}`;
  return new URL(`./route-icons/${name}.svg`, import.meta.url).href;
};

/** El dibujo de la ruta, en su color fuerte. */
export function RouteIcon({ route, className }: { route: string; className?: string }) {
  return <img src={icon(route, true)} alt="" className={className} />;
}

/**
 * Insignia de la ruta: solo el contorno mientras no se visita el lugar, en color fuerte después.
 * El contorno cambia con el tono del mapa para que siempre contraste.
 */
export function RouteBadge({
  route,
  visited,
  tone,
  className,
}: {
  route: string;
  visited: boolean;
  tone?: Tone;
  className?: string;
}) {
  return (
    <img
      src={icon(route, visited, tone)}
      alt=""
      data-visited={visited}
      className={cx("size-8 shrink-0", className)}
    />
  );
}
