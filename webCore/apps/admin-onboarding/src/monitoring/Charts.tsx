import type { MonitoringSnapshot } from "@localidad/api-sdk";
import { Empty } from "@localidad/design-system";
import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { clock, ms, percent } from "./status";

const axis = {
  stroke: "var(--rl-border)",
  tick: { fill: "var(--rl-muted)", fontSize: 13 },
  tickLine: false,
} as const;
const STEP = 15_000;

interface TipRow {
  label: string;
  value: string;
  color: string;
}
function Tip({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="rounded-control border border-line bg-surface px-3 py-2 shadow-md">
      <p className="text-sm text-muted">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-4" style={{ background: r.color }} />
          <strong className="tabular-nums">{r.value}</strong>{" "}
          <span className="text-muted">{r.label}</span>
        </p>
      ))}
    </div>
  );
}

function Figure({
  title,
  note,
  legend,
  children,
}: {
  title: string;
  note: string;
  legend?: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className="min-w-0 rounded-card border border-line bg-surface p-4">
      <figcaption className="mb-3">
        <h3 className="text-lg font-bold">{title}</h3>
        <p className="text-muted">{note}</p>
        {legend}
      </figcaption>
      {children}
    </figure>
  );
}

/** Un punto cada 15 s, también cuando no hubo tráfico: sin huecos engañosos. */
function timeline(s: MonitoringSnapshot) {
  const points = new Map(s.series.map((p) => [Math.floor(Date.parse(p.at) / STEP), p]));
  const end = Math.floor(Date.parse(s.generated_at) / STEP);
  return Array.from({ length: Math.floor((s.window_seconds * 1000) / STEP) }, (_, i) => {
    const at = end - Math.floor((s.window_seconds * 1000) / STEP) + 1 + i;
    const p = points.get(at);
    return {
      at: new Date(at * STEP).toISOString(),
      ok: (p?.total ?? 0) - (p?.errors ?? 0),
      errors: p?.errors ?? 0,
      avg: p?.avg_ms ?? null,
    };
  });
}

export function moduleRows(s: MonitoringSnapshot) {
  const rows = new Map<
    string,
    { module: string; total: number; errors: number; p95: number; sum: number; timed: number }
  >();
  for (const x of s.stats) {
    const r = rows.get(x.module) ?? {
      module: x.module,
      total: 0,
      errors: 0,
      p95: 0,
      sum: 0,
      timed: 0,
    };
    r.total += x.total;
    r.errors += x.errors;
    r.p95 = Math.max(r.p95, x.p95_ms ?? 0);
    if (x.avg_ms !== null) {
      r.sum += x.avg_ms * x.total;
      r.timed += x.total;
    }
    rows.set(x.module, r);
  }
  return [...rows.values()]
    .map((r) => ({ ...r, avg: r.timed ? r.sum / r.timed : null, rate: r.errors / r.total }))
    .sort((a, b) => b.p95 - a.p95);
}

export function Charts({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const line = timeline(snapshot);
  const modules = moduleRows(snapshot);
  const height = Math.max(120, modules.length * 34 + 30);
  const minutes = Math.round(snapshot.window_seconds / 60);
  if (modules.length === 0)
    return (
      <Empty title="Sin actividad en este momento">
        Abre el sitio de un negocio y verás aquí sus peticiones.
      </Empty>
    );
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <Figure
        title="Peticiones"
        note={`Cada 15 segundos, últimos ${minutes} minutos`}
        legend={
          <p className="mt-1 flex gap-4 text-sm">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-5 bg-[var(--viz-1)]" /> Correctas
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-5 bg-[var(--viz-2)]" /> Con error
            </span>
          </p>
        }
      >
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={line} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
            <XAxis
              dataKey="at"
              tickFormatter={(v: string) => clock(v).slice(0, 5)}
              minTickGap={48}
              {...axis}
            />
            <YAxis allowDecimals={false} axisLine={false} {...axis} />
            <Tooltip
              cursor={{ stroke: "var(--rl-muted)" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof line)[number] | undefined;
                return active && p ? (
                  <Tip
                    title={clock(p.at)}
                    rows={[
                      { label: "correctas", value: String(p.ok), color: "var(--viz-1)" },
                      { label: "con error", value: String(p.errors), color: "var(--viz-2)" },
                    ]}
                  />
                ) : null;
              }}
            />
            <Line
              dataKey="ok"
              stroke="var(--viz-1)"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="errors"
              stroke="var(--viz-2)"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </Figure>
      <Figure title="Latencia media" note={`Milisegundos, últimos ${minutes} minutos`}>
        <ResponsiveContainer width="100%" height={222}>
          <LineChart data={line} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
            <XAxis
              dataKey="at"
              tickFormatter={(v: string) => clock(v).slice(0, 5)}
              minTickGap={48}
              {...axis}
            />
            <YAxis axisLine={false} {...axis} />
            <Tooltip
              cursor={{ stroke: "var(--rl-muted)" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof line)[number] | undefined;
                return active && p ? (
                  <Tip
                    title={clock(p.at)}
                    rows={[{ label: "de media", value: ms(p.avg), color: "var(--viz-1)" }]}
                  />
                ) : null;
              }}
            />
            <Line
              dataKey="avg"
              stroke="var(--viz-1)"
              strokeWidth={2}
              dot={{ r: 2.5, fill: "var(--viz-1)", strokeWidth: 0 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </Figure>
      <Figure title="Latencia por módulo" note="El 95 % de las peticiones tarda menos que esto">
        <ModuleBars data={modules} dataKey="p95" height={height} color="var(--viz-1)" format={ms} />
      </Figure>
      <Figure
        title="Errores por módulo"
        note={`Se abre una alerta cuando pasa de ${percent(snapshot.threshold)}`}
      >
        <ModuleBars
          data={modules}
          dataKey="rate"
          height={height}
          color="var(--viz-2)"
          format={percent}
        />
      </Figure>
      <details className="rounded-card border border-line bg-surface p-4 xl:col-span-2">
        <summary className="cursor-pointer font-semibold">Ver los números por módulo</summary>
        <div className="overflow-x-auto">
          <table className="mt-3 w-full min-w-[34rem] text-left tabular-nums">
            <thead>
              <tr className="border-b border-line">
                {["Módulo", "Peticiones", "Errores", "% de error", "Media", "p95"].map((h) => (
                  <th key={h} scope="col" className="py-2 pr-4">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {modules.map((m) => (
                <tr key={m.module} className="border-b border-line">
                  <th scope="row" className="py-2 pr-4 font-semibold">
                    {m.module}
                  </th>
                  <td className="pr-4">{m.total}</td>
                  <td className="pr-4">{m.errors}</td>
                  <td className="pr-4">{percent(m.rate)}</td>
                  <td className="pr-4">{ms(m.avg)}</td>
                  <td>{ms(m.p95)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

type Row = ReturnType<typeof moduleRows>[number];

function ModuleBars({
  data,
  dataKey,
  height,
  color,
  format,
}: {
  data: Row[];
  dataKey: "p95" | "rate";
  height: number;
  color: string;
  format: (n: number) => string;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 0, right: 56, bottom: 0, left: 0 }}
        barSize={14}
      >
        <XAxis
          type="number"
          hide
          domain={[0, dataKey === "rate" ? (max: number) => Math.max(max, 0.05) : "dataMax"]}
        />
        <YAxis type="category" dataKey="module" width={158} axisLine={false} {...axis} />
        <Tooltip
          cursor={{ fill: "var(--rl-text)", fillOpacity: 0.05 }}
          content={({ active, payload }) => {
            const r = payload?.[0]?.payload as Row | undefined;
            return active && r ? (
              <Tip
                title={r.module}
                rows={[
                  {
                    label: dataKey === "p95" ? "p95" : `de error (${r.errors} de ${r.total})`,
                    value: format(r[dataKey]),
                    color,
                  },
                ]}
              />
            ) : null;
          }}
        />
        <Bar dataKey={dataKey} fill={color} radius={[0, 4, 4, 0]} isAnimationActive={false}>
          <LabelList
            dataKey={dataKey}
            position="right"
            fill="var(--rl-text)"
            fontSize={13}
            formatter={(v) => format(Number(v))}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
