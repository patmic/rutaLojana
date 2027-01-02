import type { ChosenOption, OrderMode } from "@localidad/api-sdk";
import { placeKey, read, write } from "@localidad/site-kit";

export interface DraftLine {
  product_id: string;
  name: string;
  options: ChosenOption[];
  note: string;
  quantity: number;
}

/** Un pedido a medio tomar. Vive en el celular: una llamada o una recarga no lo borran. */
export interface Draft {
  /** Viaja con el pedido: si se envía dos veces, el servidor sabe que es el mismo. */
  key: string;
  lines: DraftLine[];
  mode: OrderMode;
  table: string;
  name: string;
  phone?: string;
  notes: string;
  /** Se cortó el internet al enviarlo: pudo haber llegado. */
  unsure?: boolean;
  at: number;
}

/** Pasado esto, la mesa ya es de otras personas. */
const OLD = 3 * 3_600_000;

export const draftId = (tenant: string, place: string | null, table?: string) =>
  `rl:borrador:${tenant}:${placeKey(place)}:${table ?? ""}`;

export function readDraft(id: string) {
  const d = read<Draft>(id);
  if (d && Date.now() - d.at < OLD && d.lines?.length) return d;
  // Trae el nombre y el celular de alguien: no se queda guardado.
  if (d) write(id, null);
  return null;
}
export const saveDraft = (id: string, d: Omit<Draft, "at"> | null) =>
  write(id, d && { ...d, at: Date.now() });

/** Cuántos platos quedaron sin enviar en esa mesa. */
export const unsent = (id: string) => readDraft(id)?.lines.reduce((n, l) => n + l.quantity, 0) ?? 0;
