import type { Location, MenuCategory, Product, Site } from "@localidad/api-sdk";
import { read } from "./store";

/** Un local del negocio. El principal no tiene identificador: es null. */
export interface Place extends Omit<Location, "location_id"> {
  id: string | null;
}

const MAIN = "principal";
/** Cómo se nombra un local en las direcciones y en "dónde no hay". */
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

export const isServed = (p: Pick<Product, "absent_at">, place: string | null) =>
  !p.absent_at.includes(placeKey(place));

/** Lo que ese local no tiene, de una lista de productos pedidos. */
export function missingAt<T extends { product_id: string }>(
  menu: MenuCategory[],
  lines: T[],
  place: string | null,
): T[] {
  const served = new Set(
    menu.flatMap((c) => c.products.filter((p) => isServed(p, place)).map((p) => p.product_id)),
  );
  return lines.filter((l) => !served.has(l.product_id));
}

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
