import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Carga datos y los vuelve a pedir con reload(). Al recargar conserva lo que ya
 * se ve, y descarta respuestas que llegan fuera de orden. Con `keep`, también lo conserva
 * cuando cambia lo que se pide: la pantalla pasa de una cosa a la otra sin quedar en blanco.
 */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[], keep = false) {
  const [state, setState] = useState<{ data?: T; error?: Error }>({});
  const loadRef = useRef(load);
  loadRef.current = load;
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const data = await loadRef.current();
      if (mine === turn.current) setState({ data });
    } catch (e) {
      if (mine === turn.current) setState((s) => ({ data: s.data, error: e as Error }));
    }
  }, []);

  useEffect(() => {
    if (!keep) setState({});
    void reload();
    return () => {
      turn.current++;
    };
  }, deps);

  return { ...state, loading: state.data === undefined && !state.error, reload };
}

/** Un motivo que la pantalla le explica a la persona, sin que lo haya dicho el servidor. */
export class Say extends Error {
  override name = "Say";
}

/** Ejecuta una acción mostrando progreso y error. Devuelve true si salió bien. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      return true;
    } catch (e) {
      // Solo los errores del servidor y los de Say traen un texto para la persona. Se miran
      // por nombre porque cada módulo tiene su propia copia de la clase.
      const known = e instanceof Error && (e.name === "ApiError" || e.name === "Say");
      if (!known) console.error(e);
      setError(known ? e.message : "No pudimos completar esto. Inténtalo de nuevo.");
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}
