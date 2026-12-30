import type { ApiClient } from "@localidad/api-sdk";
import { Notice, StarInput, toast, useAction, useAsync } from "@localidad/design-system";
import { RATED_EVENT, RateComment } from "@localidad/site-kit";

/** Califica el negocio después de una reserva cumplida. Los platos, desde el pedido. */
export function RateVisit({ business, client }: { business: string; client: ApiClient }) {
  const mine = useAsync(() => client.get("/api/orders/mine/ratings"), [client]);
  const { busy, error, run } = useAction();
  if (!mine.data) return null;
  const own = mine.data.find((r) => r.product_id === null);
  const stars = own?.stars;
  return (
    <section
      aria-label="Tu calificación"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-card border border-line bg-surface p-4"
    >
      <div>
        <h3 className="text-lg font-bold">
          {stars ? "Tu calificación" : "¿Cómo estuvo tu visita?"}
        </h3>
        <p className="text-muted">{business}</p>
      </div>
      <StarInput
        label={business}
        value={stars}
        disabled={busy}
        onChange={(value) =>
          void run(async () => {
            await client.put("/api/orders/mine/ratings", { product_id: null, stars: value });
            await mine.reload();
            dispatchEvent(new Event(RATED_EVENT));
            toast("Gracias por tu calificación");
          })
        }
      />
      {own && <RateComment key={own.comment} client={client} mine={own} onSaved={mine.reload} />}
      {error && <Notice tone="bad">{error}</Notice>}
    </section>
  );
}
