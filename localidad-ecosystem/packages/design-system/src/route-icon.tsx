import { cx } from "./controls";

/** Cada ruta tiene dos dibujos en route-icons/. Una ruta nueva usa «otra» hasta tener el suyo. */
const routes = new Set(["brasa", "cafe", "centro", "miradores", "mi-ruta", "norte", "sur"]);

const icon = (route: string, visited: boolean) => {
  const name = `${routes.has(route) ? route : "otra"}-${visited ? "visitado" : "base"}`;
  return new URL(`./route-icons/${name}.svg`, import.meta.url).href;
};

/** El dibujo de la ruta, en su color fuerte. */
export function RouteIcon({ route, className }: { route: string; className?: string }) {
  return <img src={icon(route, true)} alt="" className={className} />;
}

/** Insignia de la ruta: en tono base mientras no se visita el lugar, en color fuerte después. */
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
    <img
      src={icon(route, visited)}
      alt=""
      data-visited={visited}
      className={cx("size-8 shrink-0", className)}
    />
  );
}
