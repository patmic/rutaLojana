import type { ApiClient, StockItem } from "@localidad/api-sdk";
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
import { isServed, placeKey } from "@localidad/site-kit";
import { PackageX } from "lucide-react";
import { useState } from "react";
import type { PlaceFilterState } from "./places";

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** "Ya no hay cecina": quien lo sabe primero lo apaga, y deja de poder pedirse. */
export function StockButton({ client, filter }: { client: ApiClient; filter: PlaceFilterState }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <PackageX aria-hidden="true" className="size-5" /> Agotados
      </Button>
      <Sheet open={open} title="¿Qué se acabó?" onClose={() => setOpen(false)}>
        {open && <Stock client={client} filter={filter} />}
      </Sheet>
    </>
  );
}

function Stock({ client, filter }: { client: ApiClient; filter: PlaceFilterState }) {
  const list = useAsync(() => client.get("/api/catalog/stock"), [client]);
  const [search, setSearch] = useState("");
  const { error, run } = useAction();
  // Con varios locales, lo que se acabó aquí puede seguir habiendo en el otro.
  const [place, setPlace] = useState(filter.current);
  const one = filter.many;
  const at = placeKey(place);
  if (list.error && !list.data) return <LoadError error={list.error} retry={list.reload} />;
  if (!list.data) return <Skeleton className="h-60" />;
  const has = (p: StockItem) => p.is_available && (!one || isServed(p, place));
  const words = plain(search.trim());
  const found = list.data
    .filter((p) => plain(p.name).includes(words))
    // Lo agotado va primero: es lo que se vuelve a encender al día siguiente.
    .sort((a, b) => Number(has(a)) - Number(has(b)));
  const gone = list.data.filter((p) => !has(p)).length;
  return (
    <div className="grid gap-4">
      <p className="text-muted">
        Apágalo y sale de la carta al instante.{" "}
        {gone > 0 && `${gone === 1 ? "Hay 1 agotado" : `Hay ${gone} agotados`}.`}
      </p>
      {one && (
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
              label={has(p) ? p.name : `${p.name}, agotado`}
              checked={has(p)}
              onChange={(available) =>
                void run(async () => {
                  await client.put(
                    "/api/catalog/products/{id}/stock",
                    { available, place: one ? at : null },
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
