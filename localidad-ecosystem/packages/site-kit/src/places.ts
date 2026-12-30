import type { ChosenOption, Location, MenuCategory, Product, Site } from "@localidad/api-sdk";
import { read } from "./store";

/** Un local del negocio. El principal no tiene identificador: es null. */
export interface Place extends Omit<Location, "location_id"> {
  id: string | null;
}

const MAIN = "principal";
/** Cómo se nombra un local en las direcciones y en lo que se guarda. */
export const placeKey = (id: string | null) => id ?? MAIN;

export function placesOf(
  b: Pick<
    Site,
    "address" | "contact_phone" | "latitude" | "longitude" | "opening_hours" | "locations"
  >,
): Place[] {
  return [
    {
      id: null,
      name: "Local principal",
      address: b.address,
      phone: b.contact_phone,
      latitude: b.latitude,
      longitude: b.longitude,
      opening_hours: b.opening_hours,
    },
    ...b.locations.map(({ location_id, ...l }) => ({ ...l, id: location_id })),
  ];
}

/** Para pedir algo de un local. Sin valor, el servidor responde por el principal. */
export const atPlace = (id: string | null): { query: Record<string, string> } => ({
  query: id ? { location: id } : {},
});

interface Wanted {
  product_id: string;
  name: string;
  options: ChosenOption[];
}

/**
 * Cada local tiene su propio menú, así que el mismo plato es otro producto en cada uno. Es
 * el mismo si se llama igual y tiene las opciones que la persona eligió.
 */
export function findDish(menu: MenuCategory[], line: Wanted): Product | undefined {
  const all = menu.flatMap((c) => c.products);
  const name = line.name.trim().toLowerCase();
  const dish =
    all.find((p) => p.product_id === line.product_id) ??
    all.find((p) => p.name.trim().toLowerCase() === name);
  const has = (o: ChosenOption) =>
    dish!.options.some((g) => g.name === o.group && g.choices.some((c) => c.name === o.choice));
  return dish && dish.price !== null && line.options.every(has) ? dish : undefined;
}

/** Lo que ese menú no tiene, de una lista de productos pedidos. */
export const missingAt = <T extends Wanted>(menu: MenuCategory[], lines: T[]) =>
  lines.filter((l) => !findDish(menu, l));

export const cartKey = (tenantId: string) => `rl:pedido:${tenantId}`;
export const localKey = (tenantId: string) => `rl:local:${tenantId}`;

export interface Draft {
  tenant_id: string;
  items: number;
  total: number;
  currency: string;
  names: string[];
  place: string | null;
}

/** Pedidos que se quedaron a medias, de todos los negocios. Viven en este equipo. */
export function readDrafts(): Draft[] {
  const prefix = cartKey("");
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage).filter((k) => k.startsWith(prefix));
  } catch {
    // Sin almacenamiento no hay borradores.
  }
  return keys.sort().flatMap((k) => {
    const cart = read<{ name: string; quantity: number; price: number; currency: string }[]>(k);
    if (!Array.isArray(cart) || !cart.length) return [];
    const tenant_id = k.slice(prefix.length);
    return [
      {
        tenant_id,
        items: cart.reduce((n, l) => n + l.quantity, 0),
        total: cart.reduce((n, l) => n + l.quantity * l.price, 0),
        currency: cart[0]!.currency,
        names: cart.map((l) => l.name),
        place: read<string>(localKey(tenant_id)),
      },
    ];
  });
}
