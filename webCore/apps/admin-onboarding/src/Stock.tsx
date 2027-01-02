import type { ApiClient, Order, StockItem } from "@localidad/api-sdk";
import {
  Button,
  Empty,
  LoadError,
  Notice,
  Sheet,
  Skeleton,
  Switch,
  TextField,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { atPlace, plain } from "@localidad/site-kit";
import { PackageX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { PlaceTag, type PlaceFilterState } from "./places";
import { ago } from "./shared";

/** "Ya no hay cecina": quien lo sabe primero lo apaga, y deja de poder pedirse. */
export function StockButton({ client, filter }: { client: ApiClient; filter: PlaceFilterState }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <PackageX aria-hidden="true" className="size-5" /> Agotados
      </Button>
      <Sheet open={open} title="¿Qué se acabó?" autosave onClose={() => setOpen(false)}>
        {open && <Stock client={client} filter={filter} />}
      </Sheet>
    </>
  );
}

/** Lo que hoy no hay, para avisar si un pedido por confirmar lo trae. */
export function useSoldOut(client: ApiClient, enabled: boolean, orders: Order[] | undefined) {
  // Solo importa con algo por confirmar, y se vuelve a mirar cuando llega otro.
  const waiting = enabled
    ? (orders ?? [])
        .filter((o) => o.status === "pending")
        .map((o) => o.order_id)
        .join()
    : "";
  const list = useAsync(
    () =>
      waiting
        ? client.get("/api/catalog/stock", { query: { location: "all" } }).catch(() => [])
        : Promise.resolve([]),
    [client, waiting],
    true,
  );
  return new Set(list.data?.filter((p) => !p.is_available).map((p) => p.product_id));
}
/** "Horchata lojana, Repe": lo que ese pedido pide y ya se acabó. */
export const goneFrom = (o: Order, soldOut: Set<string>) =>
  o.status === "pending"
    ? [...new Set(o.items.filter((i) => soldOut.has(i.product_id)).map((i) => i.name))].join(", ")
    : "";

const CHECK_EVERY = 5 * 60_000;

/**
 * Lo que lleva seis horas agotado: puede que ya haya y nadie se acordó de encenderlo. Se
 * pregunta donde el equipo trabaja, y no se insiste si dicen que no.
 */
export function StockAsk({ client, filter }: { client: ApiClient; filter: PlaceFilterState }) {
  const list = useAsync(
    () => client.get("/api/catalog/stock", { query: { location: "all" } }),
    [client],
  );
  const { busy, error, run } = useAction();
  const { reload } = list;
  useEffect(() => {
    const look = () => document.visibilityState === "visible" && void reload();
    const timer = setInterval(look, CHECK_EVERY);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [reload]);
  const asked = list.data?.filter((p) => p.ask && filter.shows(p)) ?? [];
  if (!asked.length) return null;
  const answer = (p: StockItem, available: boolean, ask?: "later" | "never") =>
    void run(async () => {
      await client.put(
        "/api/catalog/products/{id}/stock",
        { available, ask },
        { params: { id: p.product_id } },
      );
      await reload();
    });
  return (
    <section aria-label="Agotados por revisar" className="grid gap-2">
      {asked.slice(0, 3).map((p) => (
        <div
          key={p.product_id}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-surface py-2 pl-4 pr-2"
        >
          <p className="min-w-0 flex-1 basis-48 leading-tight">
            <strong className="block text-lg">¿Ya hay {p.name}?</strong>
            <span className="text-sm text-muted">
              Está como agotado desde {ago(p.sold_out_at!)}.
            </span>{" "}
            <PlaceTag name={filter.nameOf(p)} />
          </p>
          <span className="flex items-center gap-1.5">
            <Button size="sm" disabled={busy} onClick={() => answer(p, true)}>
              Sí, ya hay
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => answer(p, false, "later")}
            >
              Todavía no
            </Button>
            <button
              type="button"
              aria-label={`No volver a preguntar por ${p.name}`}
              title="No volver a preguntar"
              disabled={busy}
              onClick={() => answer(p, false, "never")}
              className="press grid size-11 place-items-center rounded-full text-muted"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </span>
        </div>
      ))}
      {asked.length > 3 && (
        <p className="text-sm text-muted">Y {asked.length - 3} más, en Agotados.</p>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
    </section>
  );
}

function Stock({ client, filter }: { client: ApiClient; filter: PlaceFilterState }) {
  // Con varios locales, lo que se acabó aquí puede seguir habiendo en el otro.
  const [place, setPlace] = useState(filter.current);
  const list = useAsync(
    () => client.get("/api/catalog/stock", atPlace(place)),
    [client, place],
    true,
  );
  const [search, setSearch] = useState("");
  const { error, run } = useAction();
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-60" />;
  const words = plain(search.trim());
  const found = list.data
    .filter((p) => plain(p.name).includes(words))
    // Lo agotado va primero: es lo que se vuelve a encender al día siguiente.
    .sort((a, b) => Number(a.is_available) - Number(b.is_available));
  const gone = list.data.filter((p) => !p.is_available).length;
  return (
    <div className="grid gap-4">
      <p className="text-muted">
        Apágalo y sale de la carta al instante.{" "}
        {gone > 0 && `${gone === 1 ? "Hay 1 agotado" : `Hay ${gone} agotados`}.`}
      </p>
      {filter.many && (
        <label className="grid gap-1">
          <span className="text-sm font-semibold">Local</span>
          <select
            value={place ?? ""}
            onChange={(e) => setPlace(e.target.value || null)}
            className="min-h-(--rl-control) rounded-control border border-line bg-surface px-3"
          >
            {filter.places.map((p) => (
              <option key={p.id ?? ""} value={p.id ?? ""}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <TextField
        label="Buscar"
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      {found.length === 0 && <Empty title="No hay platos con ese nombre" />}
      <ul className="divide-y divide-line">
        {found.map((p) => (
          <li key={p.product_id} className="py-1.5">
            <Switch
              label={p.is_available ? p.name : `${p.name}, agotado`}
              checked={p.is_available}
              onChange={(available) =>
                void run(async () => {
                  await client.put(
                    "/api/catalog/products/{id}/stock",
                    { available },
                    { params: { id: p.product_id } },
                  );
                  await list.reload();
                })
              }
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
