import { money, smallUrl, type ApiClient, type Category, type Product } from "@localidad/api-sdk";
import {
  Button,
  cx,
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
import { Box, Check, Pencil, Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { isServed, placeKey } from "@localidad/site-kit";
import { tenantPlaces } from "../places";
import { ProductForm, productInput } from "../ProductForm";
import { DeleteButton, Panel, Title, type SectionProps } from "../shared";

type Editing =
  { kind: "category"; item?: Category } | { kind: "product"; item?: Product; category?: string };

export function Menu({ client, tenant }: SectionProps) {
  const places = tenantPlaces(tenant);
  const data = useAsync(async () => {
    const [categories, products] = await Promise.all([
      client.get("/api/catalog/categories"),
      client.get("/api/catalog/products"),
    ]);
    return { categories, products };
  }, [client]);
  const [editing, setEditing] = useState<Editing>();
  const { error, run } = useAction();
  const close = () => setEditing(undefined);
  const done = async () => {
    close();
    await data.reload();
  };

  if (data.error && !data.data) return <LoadError error={data.error} retry={data.reload} />;
  if (!data.data) return <Skeleton className="h-60" />;
  const { categories, products } = data.data;
  const change = (p: Product, now: Partial<Pick<Product, "is_available" | "absent_at">>) =>
    void run(async () => {
      await client.put(
        "/api/catalog/products/{id}",
        { ...productInput(p), ...now },
        { params: { id: p.product_id } },
      );
      await data.reload();
    });
  return (
    <div className="grid grid-cols-1 gap-5">
      <Title
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditing({ kind: "category" })}>
              <Plus aria-hidden="true" className="size-5" /> Categoría
            </Button>
            <Button
              disabled={categories.length === 0}
              onClick={() => setEditing({ kind: "product" })}
            >
              <Plus aria-hidden="true" className="size-5" /> Producto
            </Button>
          </>
        }
      >
        Menú y servicios
      </Title>
      {error && <Notice tone="bad">{error}</Notice>}
      {categories.length === 0 && (
        <Empty title="Tu menú está vacío">
          Crea primero una categoría, por ejemplo “Platos fuertes” o “Servicios”.
        </Empty>
      )}
      {categories.map((c) => {
        const items = products.filter((p) => p.category_id === c.category_id);
        return (
          <Panel
            key={c.category_id}
            title={c.name}
            hint={c.is_active ? c.description || undefined : "Oculta: tus clientes no la ven."}
            actions={
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Editar la categoría ${c.name}`}
                onClick={() => setEditing({ kind: "category", item: c })}
              >
                <Pencil aria-hidden="true" className="size-4" /> Editar
              </Button>
            }
          >
            <ul className="-my-1 divide-y divide-line">
              {items.map((p) => (
                <li
                  key={p.product_id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5"
                >
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    onClick={() => setEditing({ kind: "product", item: p })}
                  >
                    {p.image_url ? (
                      <img
                        src={smallUrl(p.image_url)}
                        alt=""
                        loading="lazy"
                        className="size-14 shrink-0 rounded-control object-cover"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="grid size-14 shrink-0 place-items-center rounded-control bg-ink/5 text-center text-xs text-muted"
                      >
                        Sin foto
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 font-semibold">
                        <span className="truncate">{p.name}</span>
                        {p.model_url && (
                          <Box aria-label="Tiene modelo 3D" className="size-4 shrink-0" />
                        )}
                      </span>
                      <span className="block truncate text-muted">
                        <span className="tabular-nums">
                          {p.price === null ? "Consultar" : money(p.price, p.currency)}
                        </span>
                        {p.options.length > 0 &&
                          `, ${p.options.length === 1 ? "1 opción" : `${p.options.length} opciones`}`}
                      </span>
                    </span>
                  </button>
                  <Switch
                    label={p.is_available ? "Hay" : "Agotado"}
                    checked={p.is_available}
                    onChange={(is_available) => change(p, { is_available })}
                  />
                  {places.length > 1 && p.is_available && (
                    <span
                      role="group"
                      aria-label={`Dónde hay ${p.name}`}
                      className="flex w-full flex-wrap gap-2"
                    >
                      {places.map((l) => {
                        const on = isServed(p, l.id);
                        const Icon = on ? Check : X;
                        return (
                          <button
                            key={l.id ?? ""}
                            type="button"
                            aria-pressed={on}
                            onClick={() =>
                              change(p, {
                                absent_at: on
                                  ? [...p.absent_at, placeKey(l.id)]
                                  : p.absent_at.filter((k) => k !== placeKey(l.id)),
                              })
                            }
                            className={cx(
                              "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-transform duration-150 ease-ui active:scale-95",
                              on ? "border-primary" : "border-dashed border-line text-muted",
                            )}
                          >
                            <Icon aria-hidden="true" className="size-4" />
                            {on ? l.name : `No hay en ${l.name}`}
                          </button>
                        );
                      })}
                    </span>
                  )}
                </li>
              ))}
              {items.length === 0 && <li className="py-3 text-muted">Sin productos.</li>}
            </ul>
            <Button
              variant="secondary"
              size="sm"
              className="justify-self-start"
              onClick={() => setEditing({ kind: "product", category: c.category_id })}
            >
              <Plus aria-hidden="true" className="size-4" /> Agregar aquí
            </Button>
          </Panel>
        );
      })}
      <Sheet
        open={editing?.kind === "category"}
        title={editing?.item ? "Editar categoría" : "Nueva categoría"}
        onClose={close}
      >
        {editing?.kind === "category" && (
          <CategoryForm
            client={client}
            item={editing.item}
            next={categories.length}
            onDone={done}
          />
        )}
      </Sheet>
      <Sheet
        open={editing?.kind === "product"}
        title={editing?.item ? "Editar producto" : "Nuevo producto"}
        onClose={close}
        wide
      >
        {editing?.kind === "product" && (
          <ProductForm
            client={client}
            item={editing.item}
            category={editing.category}
            categories={categories}
            places={places}
            next={products.length}
            onDone={done}
          />
        )}
      </Sheet>
    </div>
  );
}

function CategoryForm({
  client,
  item,
  next,
  onDone,
}: {
  client: ApiClient;
  item?: Category;
  next: number;
  onDone: () => Promise<void>;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [active, setActive] = useState(item?.is_active ?? true);
  const [position, setPosition] = useState(String(item?.position ?? next));
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = {
      name: name.trim(),
      description: description.trim(),
      is_active: active,
      position: Number(position),
    };
    void run(async () => {
      if (item)
        await client.put("/api/catalog/categories/{id}", body, {
          params: { id: item.category_id },
        });
      else await client.post("/api/catalog/categories", body);
      await onDone();
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Nombre"
        required
        maxLength={80}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <TextField
        label="Descripción (opcional)"
        maxLength={200}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <TextField
        label="Orden"
        type="number"
        min={0}
        required
        value={position}
        onChange={(e) => setPosition(e.target.value)}
      />
      <Switch label="Visible en la carta" checked={active} onChange={setActive} />
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex justify-between gap-3">
        <Button type="submit" busy={busy}>
          Guardar categoría
        </Button>
        {item && (
          <DeleteButton
            busy={busy}
            onDelete={() =>
              void run(async () => {
                await client.delete("/api/catalog/categories/{id}", {
                  params: { id: item.category_id },
                });
                await onDone();
              })
            }
          />
        )}
      </div>
    </form>
  );
}
