import type { NetworkCard } from "@localidad/api-sdk";
import { useAsync } from "@localidad/design-system";
import { isUpcoming, time, type Account } from "@localidad/site-kit";
import { useEffect, useMemo, useRef } from "react";

/** Lo que la persona ya tiene en cada negocio: su próxima reserva, sus estrellas y si ya fue. */
export function useMine(account: Account, moment: string) {
  const token = account.customer?.access_token;
  const client = useMemo(() => account.networkClient(), [account]);
  const data = useAsync(async () => {
    if (!token) return null;
    const [reservations, cards, orders] = await Promise.all([
      client.get("/api/me/reservations"),
      client.get("/api/me/loyalty"),
      client.get("/api/me/orders"),
    ]);
    return { reservations, cards, orders };
  }, [client, token]);
  // Al cerrar un negocio pudo quedar una reserva nueva.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else if (token) void data.reload();
  }, [moment]);

  return useMemo(() => {
    const booked = new Map<string, string>();
    const today = new Date().toDateString();
    const next = (data.data?.reservations ?? [])
      .filter(isUpcoming)
      .sort((a, b) => a.reserved_for.localeCompare(b.reserved_for));
    for (const r of next) {
      if (booked.has(r.tenant_id)) continue;
      const at = new Date(r.reserved_for);
      const day = at.toLocaleDateString("es-EC", {
        timeZone: "America/Guayaquil",
        day: "numeric",
        month: "short",
      });
      booked.set(
        r.tenant_id,
        at.toDateString() === today ? time(r.reserved_for) : `${day}, ${time(r.reserved_for)}`,
      );
    }
    const cards = new Map<string, NetworkCard>(
      (data.data?.cards ?? []).map((c) => [c.tenant_id, c]),
    );
    // Fue: pagó un pedido, cumplió una reserva o el local le sumó una estrella.
    const visited = new Set<string>([
      ...(data.data?.orders ?? []).filter((o) => o.status === "paid").map((o) => o.tenant_id),
      ...(data.data?.reservations ?? [])
        .filter(
          (r) =>
            r.status === "completed" ||
            (r.status === "seated" && !!r.ends_at && new Date(r.ends_at) < new Date()),
        )
        .map((r) => r.tenant_id),
      ...(data.data?.cards ?? []).filter((c) => c.last_movement).map((c) => c.tenant_id),
    ]);
    return { booked, cards, visited };
  }, [data.data]);
}
export type Mine = ReturnType<typeof useMine>;
