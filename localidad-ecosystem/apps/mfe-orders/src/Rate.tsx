import type { ApiClient, Order, OwnRating } from "@localidad/api-sdk";
import { Notice, StarInput, toast, useAction } from "@localidad/design-system";
import { RATED_EVENT, RateComment } from "@localidad/site-kit";

/** Califica el negocio y cada plato de un pedido ya pagado. */
export function Rate({
  order,
  business,
  mine,
  client,
  onRated,
}: {
  order: Order;
  business: string;
  mine: OwnRating[];
  client: ApiClient;
  onRated: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const stars = (id: string | null) => mine.find((r) => r.product_id === id)?.stars;
  const own = mine.find((r) => r.product_id === null);
  const rate = (product_id: string | null, value: number) =>
    void run(async () => {
      await client.put("/api/orders/mine/ratings", { product_id, stars: value });
      await onRated();
      dispatchEvent(new Event(RATED_EVENT));
      toast("Gracias por tu calificación");
    });
  // Un plato con distintas opciones es más de una línea, y se califica una vez.
  const dishes = [...new Map(order.items.map((i) => [i.product_id, i.name])).entries()];
  return (
    <section aria-label="Tu calificación" className="mt-1 grid gap-2 border-t border-line pt-3">
      <p className="font-bold">¿Cómo estuvo?</p>
      <ul className="grid gap-1">
        {[[null, business] as const, ...dishes].map(([id, name]) => (
          <li key={id ?? "negocio"} className="flex flex-wrap items-center justify-between gap-x-3">
            <span className={id ? "text-muted" : "font-semibold"}>{name}</span>
            <StarInput
              label={name}
              value={stars(id)}
              disabled={busy}
              onChange={(n) => rate(id, n)}
            />
          </li>
        ))}
      </ul>
      {own && <RateComment key={own.comment} client={client} mine={own} onSaved={onRated} />}
      {error && <Notice tone="bad">{error}</Notice>}
    </section>
  );
}
