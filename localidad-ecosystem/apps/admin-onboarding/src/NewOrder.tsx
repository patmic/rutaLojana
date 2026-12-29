import {
  money,
  type ApiClient,
  type ChosenOption,
  type OrderMode,
  type Product,
} from "@localidad/api-sdk";
import {
  Button,
  ChoiceGroup,
  Empty,
  LoadError,
  Notice,
  Skeleton,
  Stepper,
  TextField,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { isServed, ProductOptions, type Place } from "@localidad/site-kit";
import { Plus } from "lucide-react";
import { useState } from "react";
import { PlaceField } from "./places";

interface Line {
  product: Product;
  quantity: number;
  options: ChosenOption[];
  note: string;
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Pedido que toma un mesero en la mesa. Entra confirmado, directo a la cocina. */
export function NewOrder({
  client,
  places,
  place,
  onDone,
}: {
  client: ApiClient;
  places: Place[];
  /** El que atiende este equipo. */
  place: string | null;
  onDone: (orderNumber: number) => Promise<void>;
}) {
  const menu = useAsync(() => client.get("/api/catalog/menu"), [client]);
  const [at, setAt] = useState(place);
  const [lines, setLines] = useState<Line[]>([]);
  const [choosing, setChoosing] = useState<Product>();
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<OrderMode>("dine_in");
  const [table, setTable] = useState("");
  const [name, setName] = useState("");
  const { busy, error, run } = useAction();

  if (menu.error && !menu.data) return <LoadError error={menu.error} retry={menu.reload} />;
  if (!menu.data) return <Skeleton className="h-60" />;

  const add = (line: Line) => {
    const same = lines.findIndex(
      (l) =>
        l.product.product_id === line.product.product_id &&
        l.note === line.note &&
        JSON.stringify(l.options) === JSON.stringify(line.options),
    );
    setLines(
      same < 0
        ? [...lines, line]
        : lines.map((l, i) => (i === same ? { ...l, quantity: l.quantity + line.quantity } : l)),
    );
    setChoosing(undefined);
  };
  const price = (l: Line) => (l.product.price ?? 0) + l.options.reduce((n, o) => n + o.price, 0);
  const total = lines.reduce((n, l) => n + price(l) * l.quantity, 0);
  const send = () =>
    void run(async () => {
      const order = await client.post("/api/orders", {
        notes: "",
        mode,
        table_label: mode === "dine_in" ? table.trim() || null : null,
        customer_name: name.trim(),
        location_id: at,
        items: lines.map((l) => ({
          product_id: l.product.product_id,
          quantity: l.quantity,
          note: l.note,
          options: l.options.map(({ group, choice }) => ({ group, choice })),
        })),
      });
      await onDone(order.order_number);
    });

  if (choosing)
    return (
      <div className="grid gap-4">
        <h3 className="text-xl font-bold">{choosing.name}</h3>
        <ProductOptions product={choosing} onAdd={(c) => add({ product: choosing, ...c })} />
        <Button variant="ghost" onClick={() => setChoosing(undefined)}>
          Volver a la carta
        </Button>
      </div>
    );

  const words = plain(search.trim());
  const found = menu.data
    .map((c) => ({
      ...c,
      products: c.products.filter(
        (p) => p.price !== null && isServed(p, at) && plain(p.name).includes(words),
      ),
    }))
    .filter((c) => c.products.length > 0);

  return (
    <div className="grid items-start gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <div className="grid gap-4">
        <PlaceField places={places} value={at} onChange={setAt} />
        <TextField
          label="Buscar en la carta"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {found.length === 0 && <Empty title="No hay platos con ese nombre" />}
        {found.map((c) => (
          <section key={c.category_id}>
            <h3 className="mb-1 font-bold text-muted">{c.name}</h3>
            <ul className="divide-y divide-line">
              {c.products.map((p) => (
                <li key={p.product_id}>
                  <button
                    type="button"
                    onClick={() =>
                      p.options.length
                        ? setChoosing(p)
                        : add({ product: p, quantity: 1, options: [], note: "" })
                    }
                    className="flex min-h-13 w-full items-center gap-3 text-left"
                  >
                    <span className="flex-1 font-semibold">{p.name}</span>
                    <span className="tabular-nums text-muted">{money(p.price!, p.currency)}</span>
                    <Plus aria-hidden="true" className="size-6 text-primary" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="grid gap-4 sm:sticky sm:top-20">
        {lines.length === 0 ? (
          <Empty title="Toca los platos para agregarlos" />
        ) : (
          <ul className="divide-y divide-line">
            {lines.map((l, i) => (
              <li key={i} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block font-semibold leading-tight">{l.product.name}</span>
                  {(l.options.length > 0 || l.note) && (
                    <span className="block text-sm text-muted">
                      {[...l.options.map((o) => o.choice), l.note].filter(Boolean).join(", ")}
                    </span>
                  )}
                </span>
                <Stepper
                  label={`Cantidad de ${l.product.name}`}
                  value={l.quantity}
                  min={0}
                  max={99}
                  onChange={(n) =>
                    setLines(
                      lines
                        .map((x, k) => (k === i ? { ...x, quantity: n } : x))
                        .filter((x) => x.quantity > 0),
                    )
                  }
                />
              </li>
            ))}
          </ul>
        )}
        <ChoiceGroup<OrderMode>
          label="Cómo lo quiere"
          value={mode}
          onChange={setMode}
          options={[
            { key: "dine_in", label: "Se sirve aquí" },
            { key: "pickup", label: "Para llevar" },
          ]}
        />
        {mode === "dine_in" && (
          <TextField
            label="Mesa"
            maxLength={20}
            value={table}
            onChange={(e) => setTable(e.target.value)}
          />
        )}
        <TextField
          label="Nombre del cliente (opcional)"
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {error && <Notice tone="bad">{error}</Notice>}
        <Button busy={busy} disabled={lines.length === 0} onClick={send}>
          Enviar a la cocina
          {total > 0 && <span className="tabular-nums">{money(total)}</span>}
        </Button>
      </div>
    </div>
  );
}
