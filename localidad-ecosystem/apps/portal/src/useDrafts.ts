import { readDrafts, type Draft } from "@localidad/site-kit";
import { useEffect, useState } from "react";

/** Pedidos sin enviar. Se arman en la página de cada negocio, que avisa al guardarlos. */
export function useDrafts(moment: string) {
  const [drafts, setDrafts] = useState<Draft[]>(readDrafts);
  useEffect(() => {
    const refresh = () => setDrafts(readDrafts());
    refresh();
    addEventListener("storage", refresh);
    return () => removeEventListener("storage", refresh);
  }, [moment]);
  return drafts;
}
