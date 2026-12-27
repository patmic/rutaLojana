import type { MonitoringSnapshot, Tenant } from "@localidad/api-sdk";
import { cx } from "@localidad/design-system";
import { health, healthText, Light, ms } from "./status";

/** Cada columna reúne el microfrontend y su servicio. */
const columns: { label: string; key?: string; modules: string[] }[] = [
  { label: "Sitio", modules: ["shell-host", "api-gateway", "tenant-auth-service"] },
  { label: "Carta", key: "catalog", modules: ["mfe-catalog", "catalog-service"] },
  { label: "Promociones", key: "promos", modules: ["mfe-promos", "promos-service"] },
  { label: "Reservas", key: "reservations", modules: ["mfe-reservations", "reservations-service"] },
  { label: "Pedidos", key: "orders", modules: ["mfe-orders", "orders-service"] },
  { label: "Premios", key: "loyalty", modules: ["mfe-loyalty", "loyalty-service"] },
];

export function Matrix({
  tenants,
  snapshot,
  selected,
  onSelect,
}: {
  tenants: Tenant[];
  snapshot: MonitoringSnapshot;
  selected?: string;
  onSelect: (tenant?: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[48rem] border-separate border-spacing-1">
        <thead>
          <tr>
            <th scope="col" className="p-2 text-left">
              Negocio
            </th>
            {columns.map((c) => (
              <th key={c.label} scope="col" className="p-2 text-left">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tenants.map((t) => (
            <tr key={t.tenant_id} className={cx(selected === t.tenant_id && "bg-primary/8")}>
              <th scope="row" className="p-0 text-left">
                <button
                  type="button"
                  aria-pressed={selected === t.tenant_id}
                  onClick={() => onSelect(selected === t.tenant_id ? undefined : t.tenant_id)}
                  className="min-h-11 rounded-control px-2 text-left font-semibold underline decoration-line underline-offset-4"
                >
                  {t.display_name}
                </button>
              </th>
              {columns.map((c) => {
                if (c.key && !t.modules.includes(c.key))
                  return (
                    <td key={c.label} className="p-2 text-muted">
                      No tiene
                    </td>
                  );
                const stats = snapshot.stats.filter(
                  (s) => s.tenant_id === t.tenant_id && c.modules.includes(s.module),
                );
                const h = health(stats, snapshot.threshold);
                const errors = stats.reduce((n, s) => n + s.errors, 0);
                const p95 = Math.max(0, ...stats.map((s) => s.p95_ms ?? 0));
                return (
                  <td key={c.label} className="rounded-control bg-surface p-2">
                    <span className="flex items-center gap-2 font-semibold">
                      <Light health={h} /> {healthText[h]}
                    </span>
                    {h !== "idle" && (
                      <span className="text-sm text-muted tabular-nums">
                        {[
                          errors > 0 && `${errors} ${errors === 1 ? "error" : "errores"}`,
                          p95 > 0 && ms(p95),
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
