import type { ApiClient } from "@localidad/api-sdk";
import { Empty, LoadError, Skeleton, Stars, useAsync } from "@localidad/design-system";
import { longDay, Panel } from "../shared";

const parts = { served: "en el salón", cooked: "en la cocina", dispatched: "en despacho" };

/** Lo que piensan los clientes. Nunca dice quién escribió: así cuentan la verdad. */
export function Reviews({ client }: { client: ApiClient }) {
  const data = useAsync(async () => {
    const [reviews, ratings, stock] = await Promise.all([
      client.get("/api/orders/reviews"),
      client.get("/api/orders/ratings"),
      client.get("/api/catalog/stock").catch(() => []),
    ]);
    const names = new Map(stock.map((p) => [p.product_id, p.name]));
    const dishes = ratings
      .flatMap((r) => {
        const name = r.product_id && names.get(r.product_id);
        return name ? [{ ...r, name }] : [];
      })
      .sort((a, b) => b.average - a.average || b.count - a.count);
    return { reviews, dishes };
  }, [client]);
  if (data.error && !data.data) return <LoadError error={data.error} retry={data.reload} />;
  if (!data.data) return <Skeleton className="h-60" />;
  const { reviews: r, dishes } = data.data;
  if (r.count === 0 && dishes.length === 0 && r.service.count === 0)
    return (
      <Empty title="Todavía no hay opiniones">
        Tus clientes califican desde su celular, después de pagar o de cumplir una reserva.
      </Empty>
    );
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <Panel title="Tu negocio" hint={r.count === 1 ? "1 voto" : `${r.count} votos`}>
        <div className="flex items-center gap-4">
          <strong className="font-heading text-5xl leading-none">
            {r.average.toLocaleString("es-EC", { minimumFractionDigits: 1 })}
          </strong>
          <Stars average={r.average} count={r.count} />
        </div>
        <ul className="grid gap-1.5">
          {[5, 4, 3, 2, 1].map((n) => {
            const votes = r.stars[n - 1] ?? 0;
            return (
              <li key={n} className="grid grid-cols-[5.5rem_1fr_2rem] items-center gap-3">
                <span>{n === 1 ? "1 estrella" : `${n} estrellas`}</span>
                <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-ink/8">
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${r.count ? (votes / r.count) * 100 : 0}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">{votes}</span>
              </li>
            );
          })}
        </ul>
      </Panel>
      <Panel title="Tus platos" hint="De la mejor nota a la más baja.">
        {dishes.length === 0 ? (
          <p className="text-muted">Aún nadie califica un plato.</p>
        ) : (
          <ul className="divide-y divide-line">
            {dishes.map((d) => (
              <li
                key={d.product_id}
                className="flex flex-wrap items-center justify-between gap-x-3 py-2"
              >
                <span className="font-semibold">{d.name}</span>
                <Stars average={d.average} count={d.count} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        title="Trato del personal"
        hint={
          r.service.count === 0
            ? "Se califica con cada pedido pagado."
            : r.service.count === 1
              ? "1 voto"
              : `${r.service.count} votos`
        }
        className="lg:col-span-2"
      >
        {r.service.count === 0 ? (
          <p className="text-muted">Aún nadie califica el trato.</p>
        ) : (
          <>
            <div className="flex items-center gap-4">
              <strong className="font-heading text-5xl leading-none">
                {r.service.average.toLocaleString("es-EC", { minimumFractionDigits: 1 })}
              </strong>
              <Stars average={r.service.average} count={r.service.count} />
            </div>
            {r.service.people.length > 0 && (
              <ul className="divide-y divide-line">
                {r.service.people.map((p) => (
                  <li
                    key={`${p.part} ${p.name}`}
                    className="flex flex-wrap items-center justify-between gap-x-3 py-2"
                  >
                    <span>
                      <strong>{p.name}</strong>
                      <span className="text-muted">, {parts[p.part]}</span>
                    </span>
                    {p.average === null ? (
                      <span className="text-sm text-muted">Desde 3 votos se ve su nota</span>
                    ) : (
                      <Stars average={p.average} count={p.count} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Panel>
      <Panel
        title="Lo que te escribieron"
        hint="Solo lo ves tú. No se publica, y no dice quién fue."
        className="lg:col-span-2"
      >
        {r.comments.length === 0 ? (
          <p className="text-muted">Cuando alguien deje un comentario, aparecerá aquí.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-x-8 gap-y-4 lg:grid-cols-2">
            {r.comments.map((c, i) => (
              <li key={i} className="grid gap-1 border-l-4 border-primary/30 pl-3">
                <p className="text-lg leading-snug [overflow-wrap:anywhere]">{c.comment}</p>
                <p className="text-sm text-muted">
                  {c.stars === 1 ? "1 estrella" : `${c.stars} estrellas`}, {longDay(c.at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
