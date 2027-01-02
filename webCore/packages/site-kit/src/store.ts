/** Estado observable mínimo para useSyncExternalStore. */
export class Store {
  private readonly listeners = new Set<() => void>();
  private version = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getVersion = () => this.version;

  protected emit() {
    this.version++;
    for (const l of this.listeners) l();
  }
}

export function read<T>(key: string, storage: () => Storage = () => localStorage): T | null {
  try {
    return JSON.parse(storage().getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

export function write(key: string, value: unknown, storage: () => Storage = () => localStorage) {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, JSON.stringify(value));
  } catch {
    // Modo privado o sin espacio: dura lo que dure la página.
  }
}
