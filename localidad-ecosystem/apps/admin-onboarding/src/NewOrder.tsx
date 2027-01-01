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
import {
  atPlace,
  findDish,
  normalizePhone,
  plain,
  read,
  write,
  type Place,
  newKey,
} from "@localidad/site-kit";
import { useEffect, useRef, useState } from "react";
import { DishList, DishView, LookSwitch, type DishLook } from "./DishView";
import { draftId, readDraft, saveDraft } from "./draft";
import { PlaceField } from "./places";
import { TableOptions } from "./sections/Floor";
import { cut, wasCut } from "./shared";

interface Line {
  product: Product;
  quantity: number;
  options: ChosenOption[];
  note: string;
}

const LOOK = "rl:ver-carta";
/** Cada cuánto se mira si algo se agotó mientras se anota. */
const REFRESH = 45_000;

/** Pedido que toma un mesero en la mesa. Entra confirmado, directo a la cocina. */
export function NewOrder({
  tenant,
  client,
  places,
  place,
  table: fixed,
  who = "",
  mode: first = "dine_in",
  areas,
  onDone,
}: {
  tenant: string;
  client: ApiClient;
  places: Place[];
  /** El que atiende este equipo. */
  place: string | null;
  /** Se toma desde una mesa: ya se sabe cuál es. */
  table?: string;
  /** Quién está sentado ahí. */
  who?: string;
  /** Con qué empieza: en el mostrador casi todo es para llevar. */
  mode?: OrderMode;
  /** Las mesas registradas. Sin ninguna, se escribe el número. */
  areas: Area[];
  onDone: (orderNumber: number) => Promise<void>;
}) {
  const id = draftId(tenant, place, fixed);
  const [draft] = useState(() => readDraft(id));
  const key = useRef(draft?.key ?? newKey());
  const [unsure, setUnsure] = useState(!!draft?.unsure);
  /** Lo que se quitó solo, porque ya no hay. */
  const [gone, setGone] = useState<string[]>([]);
  const [at, setAt] = useState(place);
  const menu = useAsync(() => client.get("/api/catalog/menu", atPlace(at)), [client, at], true);
  const [lines, setLines] = useState<Line[]>([]);
  const [seeing, setSeeing] = useState<Product>();
  const [look, setLook] = useState<DishLook>(() => read<DishLook>(LOOK) ?? "lista");
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<OrderMode>(draft?.mode ?? first);
  const [table, setTable] = useState(fixed ?? draft?.table ?? "");
  const [name, setName] = useState(draft?.name ?? who);
  const [phone, setPhone] = useState(draft?.phone ?? "");
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const summary = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction();
  // Hasta que se envía, salir de aquí lo borraría.
  const sheet = useSheet();
  const started = lines.length > 0 || !!notes || name !== who;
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
  // La carta puede cambiar mientras se anota: otro local, o un plato que se agotó. Lo elegido
  // pasa al mismo plato si lo hay, y lo que se quitó se dice por su nombre.
  const opened = useRef(false);
  useEffect(() => {
    if (!menu.data) return;
    const before = opened.current
      ? lines.map((l) => ({ ...l, product_id: l.product.product_id, name: l.product.name }))
      : (draft?.lines ?? []);
    opened.current = true;
    if (!before.length || unsure) return;
    const missing: string[] = [];
    const kept = before.flatMap(({ product_id, name, options, note, quantity }) => {
      const product = findDish(menu.data!, { product_id, name, options });
      if (!product) missing.push(name);
      return product ? [{ product, options, note, quantity }] : [];
    });
    setLines(kept);
    if (missing.length) setGone((g) => [...new Set([...g, ...missing])]);
  }, [menu.data]);
  useEffect(() => {
    const timer = setInterval(() => void menu.reload(), REFRESH);
    return () => clearInterval(timer);
  }, [menu.reload]);
  // Se guarda con cada cambio, desde que se sabe qué había.
  useEffect(() => {
    if (!opened.current || unsure) return;
    const kept = lines.map(({ product, options, note, quantity }) => ({
      product_id: product.product_id,
      name: product.name,
      options,
      note,
      quantity,
    }));
    saveDraft(
      id,
      kept.length ? { key: key.current, lines: kept, mode, table, name, phone, notes } : null,
    );
  }, [lines, mode, table, name, phone, notes]);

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
  const post = async (body: Parameters<typeof client.post<"/api/orders">>[1]) => {
    // Se marca antes de salir: si la app se cierra a la mitad, tampoco se sabe si llegó.
    const going = readDraft(id);
    if (going) saveDraft(id, { ...going, unsure: true });
    try {
      return await client.post("/api/orders", body);
    } catch (e) {
      const d = readDraft(id);
      if (wasCut(e)) {
        if (d) saveDraft(id, { ...d, unsure: true });
        setUnsure(true);
      } else {
        // El servidor contestó: ese pedido no entró y se puede corregir.
        // Lo que quede por enviar ya es otro pedido.
        if ((e as { code?: string }).code === "already_sent") key.current = newKey();
        if (d) saveDraft(id, { ...d, key: key.current, unsure: false });
        setUnsure(false);
        await menu.reload();
      }
      throw cut(e);
    }
  };
  const send = () =>
    void run(async () => {
      const order = await post({
        request_key: key.current,
        notes: notes.trim(),
        mode,
        table_label: mode === "dine_in" ? table.trim() || null : null,
        customer_name: name.trim(),
        customer_phone: mode === "pickup" && phone.trim() ? normalizePhone(phone) : "",
        location_id: at,
        items: lines.map((l) => ({
          product_id: l.product.product_id,
          quantity: l.quantity,
          note: l.note,
          options: l.options.map(({ group, choice }) => ({ group, choice })),
        })),
      });
      saveDraft(id, null);
      await onDone(order.order_number);
    });
  /** Repite tal cual lo que pudo haber llegado: con la misma clave, no se duplica. */
  const again = () =>
    void run(async () => {
      const d = readDraft(id) ?? draft!;
      const order = await post({
        request_key: d.key,
        notes: d.notes.trim(),
        mode: d.mode,
        table_label: d.mode === "dine_in" ? d.table.trim() || null : null,
        customer_name: d.name.trim(),
        customer_phone: d.mode === "pickup" && d.phone?.trim() ? normalizePhone(d.phone) : "",
        location_id: at,
        items: d.lines.map((l) => ({
          product_id: l.product_id,
          quantity: l.quantity,
          note: l.note,
          options: l.options.map(({ group, choice }) => ({ group, choice })),
        })),
      });
      saveDraft(id, null);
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

  // Pudo haber llegado: cambiarlo ahora haría que la cocina tenga una cosa y esta pantalla otra.
  if (unsure) {
    const sent = readDraft(id) ?? draft;
    return (
      <div className="grid gap-4">
        <Notice tone="warn">
          Se cortó el internet al enviarlo y no sabemos si llegó. Toca Enviar otra vez: si ya estaba
          en la cocina, no se repite.
        </Notice>
        <ul className="divide-y divide-line">
          {sent?.lines.map((l, i) => (
            <li key={i} className="py-2">
              <strong className="tabular-nums">{l.quantity} ×</strong> {l.name}
              {(l.options.length > 0 || l.note) && (
                <span className="block text-sm text-muted">
                  {[...l.options.map((o) => o.choice), l.note].filter(Boolean).join(", ")}
                </span>
              )}
            </li>
          ))}
        </ul>
        {error && <Notice tone="bad">{error}</Notice>}
        <Button busy={busy} className="min-h-14 text-lg" onClick={again}>
          Enviar otra vez
        </Button>
      </div>
    );
  }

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
      className="grid grid-cols-1 items-start gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]"
    >
      <div className="grid gap-4">
        {gone.length > 0 && (
          <Notice tone="warn">
            Ya no hay {gone.join(", ")}. Lo quitamos del pedido: avísale a la mesa.
          </Notice>
        )}
        {draft && lines.length > 0 && gone.length === 0 && (
          <p className="flex flex-wrap items-center justify-between gap-x-3 text-muted">
            Seguimos donde te quedaste.
            <button
              type="button"
              className="min-h-11 font-semibold text-ink underline underline-offset-4"
              onClick={() => {
                setLines([]);
                setNotes("");
                setName(who);
              }}
            >
              Empezar de nuevo
            </button>
          </p>
        )}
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
            p.options.some((o) => o.required)
              ? see(p)
              : add({ product: p, quantity: 1, options: [], note: "" })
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
        {mode === "pickup" && (
          <TextField
            label="Celular (opcional)"
            hint="Para avisarle por WhatsApp cuando esté listo."
            type="tel"
            placeholder="099 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        )}
        {error && <Notice tone="bad">{error}</Notice>}
        <Button busy={busy} disabled={lines.length === 0} onClick={send}>
          Enviar a la cocina
          {total > 0 && <span className="tabular-nums">{money(total)}</span>}
        </Button>
      </div>
    </div>
  );
}
