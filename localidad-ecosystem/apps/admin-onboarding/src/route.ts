import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  addEventListener("hashchange", cb);
  return () => removeEventListener("hashchange", cb);
};

/** Rutas: #/ (inicio), #/<página de la agencia>, #/n/<negocio>/<sección> */
export function useRoute() {
  const parts = useSyncExternalStore(subscribe, () => location.hash).split("/");
  return parts[1] === "n"
    ? { tenant: parts[2], section: parts[3] }
    : { tenant: undefined, section: parts[1] };
}

export const businessHref = (tenant: string, section = "") => `#/n/${tenant}/${section}`;
