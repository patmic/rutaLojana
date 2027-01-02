import { lazy, Suspense, useEffect, useImperativeHandle, useRef, useState } from "react";
import { FlatMap } from "./FlatMap";
import type { MapHandle, MapProps } from "./pins";

/** Trae el mapa 3D. Sin conexión para traerlo, queda el 2D. */
const load3D = () =>
  import("./RouteMap").catch(() => ({ default: FlatMap as typeof import("./RouteMap").default }));
const RouteMap = lazy(load3D);
/** Empieza a traer el mapa 3D antes de que haga falta. */
export const warm3D = () => void load3D();

/** El mapa de la ciudad: en 3D, o en 2D para los equipos que no lo mueven con soltura. */
export function CityMap({
  ref,
  flat,
  tiles,
  ...props
}: MapProps & {
  flat: boolean;
  /** Dirección de la app, si el mapa se ve desde otra página. */
  tiles?: string;
}) {
  const inner = useRef<MapHandle>(null);
  // El mapa puede llegar después de que le pidan caminar, o cambiar a medio recorrido.
  const last = useRef<Parameters<MapHandle["walk"]>>(undefined);
  useImperativeHandle(
    ref,
    () => ({
      walk(...to) {
        last.current = to;
        inner.current?.walk(...to);
      },
      overview: () => inner.current?.overview(),
      locate: () => inner.current?.locate(),
    }),
    [],
  );
  // Terminada la guía, la cámara vuelve a la parada.
  const guided = useRef(false);
  useEffect(() => {
    if (guided.current && !props.guide && last.current) inner.current?.walk(...last.current);
    guided.current = !!props.guide;
  }, [!!props.guide]);
  const shared = {
    ...props,
    ref: inner,
    onReady() {
      if (last.current) inner.current?.walk(...last.current);
      props.onReady?.();
    },
  };
  const [no3D, setNo3D] = useState(false);
  if (flat || no3D) return <FlatMap {...shared} tiles={tiles} />;
  return (
    <Suspense fallback={<div className="rl-map" data-tone={props.tone} />}>
      <RouteMap {...shared} onUnavailable={() => setNo3D(true)} />
    </Suspense>
  );
}
