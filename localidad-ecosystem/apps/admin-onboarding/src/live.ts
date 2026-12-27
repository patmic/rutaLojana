import type { ApiClient, Order, Reservation } from "@localidad/api-sdk";
import { useAsync } from "@localidad/design-system";
import { useLive } from "@localidad/site-kit";
import { useEffect, useRef } from "react";

/** Pedidos al instante, con una campanita cuando entra uno nuevo. */
export function useOrders(client: ApiClient, enabled: boolean) {
  const orders = useAsync<Order[]>(
    () => (enabled ? client.get("/api/orders") : Promise.resolve([])),
    [client, enabled],
  );
  useLive(client, "/api/orders/stream", () => void orders.reload(), enabled);

  const newest = Math.max(
    0,
    ...(orders.data ?? []).filter((o) => o.status === "pending").map((o) => o.order_number),
  );
  const seen = useRef<number>(undefined);
  useEffect(() => {
    if (!orders.data) return;
    if (seen.current !== undefined && newest > seen.current) ring();
    seen.current = Math.max(seen.current ?? 0, newest);
  }, [orders.data, newest]);
  return orders;
}

export function useReservations(client: ApiClient, enabled: boolean) {
  const list = useAsync<Reservation[]>(
    () => (enabled ? client.get("/api/reservations") : Promise.resolve([])),
    [client, enabled],
  );
  useLive(client, "/api/reservations/stream", () => void list.reload(), enabled);
  return list;
}

let audio: AudioContext | undefined;
// Los navegadores solo permiten sonido después de tocar la página una vez.
addEventListener("pointerdown", () => (audio ??= new AudioContext()), { once: true });

function ring() {
  if (!audio) return;
  void audio.resume();
  const start = audio.currentTime;
  for (const [i, frequency] of [880, 1318].entries()) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const at = start + i * 0.18;
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.28, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.7);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.75);
  }
}
