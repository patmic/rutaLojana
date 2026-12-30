import {
  money,
  type ApiClient,
  type Area,
  type ChosenOption,
  type OrderMode,
  type Product,
} from "@localidad/api-sdk";
import {
  Button,
  ChoiceGroup,
  cx,
  Empty,
  LoadError,
  Notice,
  SelectField,
  Skeleton,
  Stepper,
  TextField,
  toast,
  useAction,
  useAsync,
  useSheet,
} from "@localidad/design-system";
import { atPlace, findDish, read, write, type Place } from "@localidad/site-kit";
import { useEffect, useRef, useState } from "react";
import { DishList, DishView, LookSwitch, type DishLook } from "./DishView";
import { PlaceField } from "./places";
import { TableOptions } from "./sections/Floor";

interface Line {
  product: Product;
  quantity: number;
  options: ChosenOption[];
  note: string;
}

const LOOK = "rl:ver-carta";
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Pedido que toma un mesero en la mesa. Entra confirmado, directo a la cocina. */
export function NewOrder({
  client,
  places,
  place,
  table: fixed,
  areas,
  onDone,
}: {
  client: ApiClient;
  places: Place[];
  /** El que atiende este equipo. */
  place: string | null;
  /** Se toma desde una mesa: ya se sabe cuál es. */
  table?: string;
  /** Las mesas registradas. Sin ninguna, se escribe el número. */
  areas: Area[];
  onDone: (orderNumber: number) => Promise<void>;
}) {
  const [at, setAt] = useState(place);
  const menu = useAsync(() => client.get("/api/catalog/menu", atPlace(at)), [client, at], true);
  const [lines, setLines] = useState<Line[]>([]);
  const [seeing, setSeeing] = useState<Product>();
  const [look, setLook] = useState<DishLook>(() => read<DishLook>(LOOK) ?? "lista");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<OrderMode>("dine_in");
  const [table, setTable] = useState(fixed ?? "");
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const summary = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction();
  // Hasta que se envía, salir de aquí lo borraría.
  const sheet = useSheet();
  const started = lines.length > 0 || !!notes || !!name;
  useEffect(() => (started ? sheet.touch() : sheet.saved()), [sheet, started]);
  // Al ver un plato se empieza por su foto, y al volver, donde se estaba.
  const top = useRef<HTMLDivElement>(null);
  const was = useRef(0);
  const scroller = () => top.current?.closest("dialog");
  useEffect(() => {
    scroller()?.scrollTo({ top: seeing ? 0 : was.current, behavior: "instant" });
  }, [!seeing]);
  const see = (p: Product) => {
    if (!seeing) was.current = scroller()?.scrollTop ?? 0;
    setSeeing(p);
  };
  // Cada local tiene su menú: lo elegido pasa al mismo plato del otro, si lo hay.
  useEffect(() => {
    if (!menu.data || !lines.length) return;
    const gone: string[] = [];
    const kept = lines.flatMap((l) => {
      const product = findDish(menu.data!, { ...l.product, options: l.options });
      if (!product) gone.push(l.product.name);
      return product ? [{ ...l, product }] : [];
    });
    setLines(kept);
    if (gone.length) toast(`En este local no hay ${gone.join(", ")}`, "info");
  }, [menu.data]);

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
    setSeeing(undefined);
  };
  const price = (l: Line) => (l.product.price ?? 0) + l.options.reduce((n, o) => n + o.price, 0);
  const total = lines.reduce((n, l) => n + price(l) * l.quantity, 0);
  const send = () =>
    void run(async () => {
      const order = await client.post("/api/orders", {
        notes: notes.trim(),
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

  const units = lines.reduce((n, l) => n + l.quantity, 0);
  const inOrder = (id: string) =>
    lines.filter((l) => l.product.product_id === id).reduce((n, l) => n + l.quantity, 0);
  const rooms = areas.filter((a) => a.location_id === at && a.tables.some((t) => t.is_active));
  const words = plain(search.trim());
  const found = menu.data
    .map((c) => ({
      ...c,
      products: c.products.filter(
        (p) =>
          p.price !== null &&
          plain([p.name, p.description, ...p.ingredients].join(" ")).includes(words),
      ),
    }))
    .filter((c) => c.products.length > 0);

  if (seeing)
    return (
      <div ref={top} data-free>
        <DishView
          dish={seeing}
          line={found.flatMap((c) => c.products)}
          onSee={see}
          onAdd={(c) => add({ product: seeing, ...c })}
          onBack={() => setSeeing(undefined)}
        />
      </div>
    );

  return (
    <div
      ref={top}
      data-free
      className="grid items-start gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]"
    >
      <div className="grid gap-4">
        {!fixed && (
          <PlaceField
            places={places}
            value={at}
            onChange={(id) => {
              setAt(id);
              setTable("");
            }}
          />
        )}
        <TextField
          label="Buscar en la carta"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <LookSwitch
          value={look}
          onChange={(v) => {
            setLook(v);
            write(LOOK, v);
          }}
        />
        <DishList
          menu={found}
          look={look}
          inOrder={inOrder}
          onSee={see}
          onAdd={(p) =>
            p.options.length ? see(p) : add({ product: p, quantity: 1, options: [], note: "" })
          }
        />
        {/* En el celular la carta es larga: el pedido se alcanza sin bajar hasta el final. */}
        <div
          className={cx(
            "sticky bottom-0 z-10 -mx-4 border-t border-line bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden",
            units === 0 && "hidden",
          )}
        >
          <Button
            className="w-full justify-between"
            onClick={() => summary.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            <span>Revisar {units === 1 ? "1 plato" : `${units} platos`}</span>
            <span className="tabular-nums">{money(total)}</span>
          </Button>
        </div>
      </div>
      <div ref={summary} className="grid scroll-mt-20 gap-4 sm:sticky sm:top-20">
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
        {!fixed && (
          <ChoiceGroup<OrderMode>
            label="Cómo lo quiere"
            value={mode}
            onChange={setMode}
            options={[
              { key: "dine_in", label: "Se sirve aquí" },
              { key: "pickup", label: "Para llevar" },
            ]}
          />
        )}
        {mode === "dine_in" &&
          !fixed &&
          (rooms.length > 0 ? (
            <SelectField label="Mesa" value={table} onChange={(e) => setTable(e.target.value)}>
              <option value="">Sin mesa todavía</option>
              <TableOptions areas={rooms} />
            </SelectField>
          ) : (
            <TextField
              label="Mesa"
              maxLength={20}
              value={table}
              onChange={(e) => setTable(e.target.value)}
            />
          ))}
        <TextField
          label="Nota para la cocina (opcional)"
          maxLength={500}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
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
