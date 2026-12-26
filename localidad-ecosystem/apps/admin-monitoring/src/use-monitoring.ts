import type { ApiClient, MonitoringEvent, MonitoringSnapshot } from "@localidad/api-sdk";
import { useEffect, useState } from "react";

const KEEP = 300;

/** Mezcla el estado que llega cada 2 s con los eventos sueltos en vivo. */
export function useMonitoring(client: ApiClient) {
  const [snapshot, setSnapshot] = useState<MonitoringSnapshot>();
  const [events, setEvents] = useState<MonitoringEvent[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const merge = (incoming: MonitoringEvent[]) =>
      setEvents((old) => {
        const known = new Set(old.map((e) => e.event_id));
        const fresh = incoming.filter((e) => !known.has(e.event_id));
        if (fresh.length === 0) return old;
        return [...fresh, ...old].sort((a, b) => b.event_id - a.event_id).slice(0, KEEP);
      });
    return client.stream(
      "/api/monitoring/stream",
      (event, data) => {
        if (event === "snapshot") {
          const s = data as MonitoringSnapshot;
          setSnapshot(s);
          merge(s.events);
        } else if (event === "events") merge(data as MonitoringEvent[]);
      },
      setConnected,
    );
  }, [client]);

  return { snapshot, events, connected };
}
