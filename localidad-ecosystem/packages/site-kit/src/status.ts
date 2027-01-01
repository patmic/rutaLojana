import type { Order, Reservation, ReservationStatus } from "@localidad/api-sdk";
import type { Tone } from "@localidad/design-system";

export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-EC", {
    timeZone: "America/Guayaquil",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

export const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-EC", {
    timeZone: "America/Guayaquil",
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/** Avisa a la carta que cambió una calificación. */
export const RATED_EVENT = "rl:calificado";

/** Avisa a la cápsula del pedido que algo cambió: así una sola conexión sirve a las dos. */
export const ORDERS_EVENT = "rl:pedidos";

export const people = (n: number) => (n === 1 ? "1 persona" : `${n} personas`);

export interface OrderProgress {
  title: string;
  help: string;
  /** Pasos cumplidos de: enviado, en cocina, listo. */
  step: 0 | 1 | 2 | 3;
  tone: Tone;
  /** El cliente todavía espera algo de este pedido. */
  active: boolean;
}

/** Cómo va el pedido, en palabras del cliente. */
export function orderProgress(o: Order): OrderProgress {
  if (o.status === "cancelled")
    return { title: "Cancelado", help: "", step: 0, tone: "neutral", active: false };
  if (o.status === "pending")
    return {
      title: "Enviado",
      help: "El negocio está por confirmarlo.",
      step: 1,
      tone: "warn",
      active: true,
    };
  const paid = o.status === "paid";
  const pay = paid ? "" : o.status === "payment" ? "Ya puedes pagar con el QR." : "";
  switch (o.kitchen_status) {
    case "queued":
      return {
        title: "Confirmado",
        help: pay || (o.ready_by ? `Estará listo cerca de las ${time(o.ready_by)}.` : ""),
        step: 1,
        tone: "good",
        active: true,
      };
    case "preparing":
      return {
        title: "En la cocina",
        help: pay || (o.ready_by ? `Estará listo cerca de las ${time(o.ready_by)}.` : ""),
        step: 2,
        tone: "primary",
        active: true,
      };
    case "ready":
      return {
        title: o.mode === "pickup" ? "Listo para retirar" : "Listo, va a tu mesa",
        help: pay || (o.mode === "pickup" ? "Muestra tu QR al llegar y te lo entregan." : ""),
        step: 3,
        tone: "good",
        active: true,
      };
    case "delivered":
      return {
        title: paid ? "Entregado" : "Entregado, falta pagar",
        help: pay,
        step: 3,
        tone: paid ? "neutral" : "warn",
        active: !paid,
      };
  }
}

export const reservationStatus: Record<ReservationStatus, [string, Tone]> = {
  waiting: ["Esperando mesa", "warn"],
  pending: ["Por confirmar", "warn"],
  confirmed: ["Confirmada", "good"],
  seated: ["En el local", "good"],
  completed: ["Terminada", "neutral"],
  cancelled: ["Cancelada", "neutral"],
  no_show: ["No asistió", "neutral"],
};

/** Ya fue: se puede calificar. Sirve también si el negocio no marcó que se fue. */
export const isFulfilled = (r: Reservation) =>
  r.status === "completed" ||
  (r.status === "seated" && !!r.ends_at && new Date(r.ends_at) < new Date());

export const isUpcoming = (r: Reservation) =>
  (r.status === "pending" || r.status === "confirmed") && new Date(r.reserved_for) > new Date();
