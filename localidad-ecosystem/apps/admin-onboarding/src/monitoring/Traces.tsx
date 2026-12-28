import type { ApiClient, MonitoringTrace } from "@localidad/api-sdk";
import {
  Badge,
  Empty,
  LoadError,
  Sheet,
  Skeleton,
  useAsync,
  type Tone,
} from "@localidad/design-system";
import { useState } from "react";
import { clock, ms } from "./status";

export const levelTone: Record<string, [string, Tone]> = {
  debug: ["Detalle", "neutral"],
  info: ["Bien", "good"],
  warning: ["Aviso", "warn"],
  error: ["Error", "bad"],
};

export function Traces({
  traces,
  client,
  name,
}: {
  traces: MonitoringTrace[];
  client: ApiClient;
  name: (id: string | null) => string;
}) {
  const [open, setOpen] = useState<string>();
  if (traces.length === 0) return <Empty title="Aún no hay trazas" />;
  return (
    <>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {traces.map((t) => (
          <li key={t.trace_id}>
            <button
              type="button"
              onClick={() => setOpen(t.trace_id)}
              className="grid w-full gap-1 px-4 py-3 text-left hover:bg-ink/5"
            >
              <span className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate font-semibold">{t.name}</span>
                <span className="shrink-0 tabular-nums">{ms(t.duration_ms)}</span>
              </span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                <Badge tone={levelTone[t.level]![1]}>{levelTone[t.level]![0]}</Badge>
                <span>{name(t.tenant_id)}</span>
                <span>{t.modules.join(" › ")}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={!!open} title="Recorrido de la petición" onClose={() => setOpen(undefined)}>
        {open && <TraceDetail id={open} client={client} />}
      </Sheet>
    </>
  );
}

function TraceDetail({ id, client }: { id: string; client: ApiClient }) {
  const spans = useAsync(
    () => client.get("/api/monitoring/traces/{trace}", { params: { trace: id } }),
    [client, id],
  );
  if (spans.error && !spans.data) return <LoadError error={spans.error} retry={spans.reload} />;
  if (!spans.data) return <Skeleton className="h-40" />;
  const longest = Math.max(1, ...spans.data.map((s) => s.duration_ms ?? 0));
  return (
    <div className="grid gap-4">
      <p className="break-all text-sm text-muted">
        X-Trace-ID: <span className="select-all font-mono text-ink">{id}</span>
      </p>
      <ol className="grid gap-4">
        {spans.data.map((s) => (
          <li key={s.event_id} className="grid gap-1">
            <p className="flex justify-between gap-3">
              <strong>{s.module}</strong>
              <span className="tabular-nums">{ms(s.duration_ms)}</span>
            </p>
            <span
              aria-hidden="true"
              className="h-3 rounded-r bg-[var(--viz-1)]"
              style={{ width: `${Math.max(1, ((s.duration_ms ?? 0) / longest) * 100)}%` }}
            />
            <p className="break-words text-sm text-muted">
              {s.source === "frontend" ? "Navegador" : "Servidor"}, {s.message}
              {s.http_status !== null && `, respuesta ${s.http_status || "sin conexión"}`},{" "}
              {clock(s.received_at)}
            </p>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted">
        El largo de cada barra es la duración de ese tramo. Cada tramo incluye el tiempo de los que
        siguen.
      </p>
    </div>
  );
}
