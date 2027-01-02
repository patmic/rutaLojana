import type { ApiClient } from "@localidad/api-sdk";
import { useAsync } from "@localidad/design-system";

export interface Dish {
  name: string;
  /** El mismo plato tiene un id en el menú de cada local. */
  ids: string[];
}

/** Los platos de un negocio, una vez cada uno aunque estén en varios locales. */
export function useDishes(client: ApiClient | undefined) {
  return useAsync(async () => {
    if (!client) return [];
    const list = await client
      .get("/api/catalog/stock", { query: { location: "all" } })
      .catch(() => []);
    const byName = new Map<string, Dish>();
    for (const p of list) {
      const key = p.name.trim().toLowerCase();
      const dish = byName.get(key) ?? { name: p.name.trim(), ids: [] };
      dish.ids.push(p.product_id);
      byName.set(key, dish);
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [client]);
}
