import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Carga datos y los vuelve a pedir con reload(). Al recargar conserva lo que ya
 * se ve, y descarta respuestas que llegan fuera de orden.
 */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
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
    setState({});
    void reload();
    return () => {
      turn.current++;
    };
  }, deps);

  return { ...state, loading: state.data === undefined && !state.error, reload };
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
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}
