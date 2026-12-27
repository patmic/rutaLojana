import { money, type ApiClient, type Category, type Product } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  Card,
  Empty,
  LoadError,
  Notice,
  SelectField,
  Sheet,
  Skeleton,
  Switch,
  TextArea,
  TextField,
  useAction,
  useAsync,
  useReadOnly,
} from "@localidad/design-system";
import { Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { orNull, type SectionProps } from "../shared";

type Editing =
  { kind: "category"; item?: Category } | { kind: "product"; item?: Product; category?: string };

export function Menu({ client }: SectionProps) {
  const data = useAsync(async () => {
    const [categories, products] = await Promise.all([
      client.get("/api/catalog/categories"),
      client.get("/api/catalog/products"),
    ]);
    return { categories, products };
  }, [client]);
  const readOnly = useReadOnly();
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
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap gap-3">
        <Button disabled={categories.length === 0} onClick={() => setEditing({ kind: "product" })}>
          <Plus aria-hidden="true" className="size-5" /> Producto
        </Button>
        <Button variant="secondary" onClick={() => setEditing({ kind: "category" })}>
          <Plus aria-hidden="true" className="size-5" /> Categoría
        </Button>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {categories.length === 0 && (
        <Empty title="Tu carta está vacía">
          Crea primero una categoría, por ejemplo “Platos fuertes”.
        </Empty>
      )}
      {categories.map((c) => {
        const items = products.filter((p) => p.category_id === c.category_id);
        return (
          <Card key={c.category_id}>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold">{c.name}</h2>
              {!c.is_active && <Badge>Oculta</Badge>}
              <Button
                variant="ghost"
                className="ml-auto px-3"
                aria-label={`Editar la categoría ${c.name}`}
                onClick={() => setEditing({ kind: "category", item: c })}
              >
                <Pencil aria-hidden="true" className="size-5" />
              </Button>
            </div>
            <ul className="divide-y divide-line">
              {items.map((p) => (
                <li key={p.product_id} className="flex items-center gap-3 py-2">
                  <button
                    type="button"
                    className="min-w-0 flex-1 py-1 text-left"
                    onClick={() => setEditing({ kind: "product", item: p })}
                  >
                    <span className="block font-semibold underline decoration-line underline-offset-4">
                      {p.name}
                    </span>
                    <span className="text-muted tabular-nums">{money(p.price, p.currency)}</span>
                  </button>
                  <Switch
                    label={p.is_available ? "Disponible" : "Agotado"}
                    checked={p.is_available}
                    onChange={(is_available) =>
                      void run(async () => {
                        await client.put(
                          "/api/catalog/products/{id}",
                          { ...input(p), is_available },
                          { params: { id: p.product_id } },
                        );
                        await data.reload();
                      })
                    }
                  />
                </li>
              ))}
              {items.length === 0 && <li className="py-3 text-muted">Sin productos.</li>}
            </ul>
            <Button
              variant="ghost"
              size="sm"
              className="mt-1"
              onClick={() => setEditing({ kind: "product", category: c.category_id })}
            >
              Agregar producto aquí
            </Button>
          </Card>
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
        title={readOnly ? "Producto" : editing?.item ? "Editar producto" : "Nuevo producto"}
        onClose={close}
      >
        {editing?.kind === "product" && (
          <ProductForm
            client={client}
            item={editing.item}
            category={editing.category}
            categories={categories}
            next={products.length}
            onDone={done}
          />
        )}
      </Sheet>
    </div>
  );
}

const input = ({
  category_id,
  name,
  description,
  price,
  image_url,
  tags,
  position,
  is_available,
}: Product) => ({ category_id, name, description, price, image_url, tags, position, is_available });

/** Borrar pide un segundo toque en el mismo botón. */
export function DeleteButton({ busy, onDelete }: { busy: boolean; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <Button
      variant={sure ? "danger" : "ghost"}
      disabled={busy}
      onBlur={() => setSure(false)}
      onClick={() => (sure ? onDelete() : setSure(true))}
    >
      {sure ? "Sí, borrar" : "Borrar"}
    </Button>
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

function ProductForm({
  client,
  item,
  category,
  categories,
  next,
  onDone,
}: {
  client: ApiClient;
  item?: Product;
  category?: string;
  categories: Category[];
  next: number;
  onDone: () => Promise<void>;
}) {
  const [f, setF] = useState({
    category_id: item?.category_id ?? category ?? categories[0]!.category_id,
    name: item?.name ?? "",
    description: item?.description ?? "",
    price: item ? String(item.price) : "",
    image_url: item?.image_url ?? "",
    tags: item?.tags.join(", ") ?? "",
    position: String(item?.position ?? next),
    is_available: item?.is_available ?? true,
  });
  const { busy, error, run } = useAction();
  const text = (
    key: "category_id" | "name" | "description" | "price" | "image_url" | "tags" | "position",
  ) => ({
    value: f[key],
    onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [key]: e.target.value })),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = {
      ...f,
      name: f.name.trim(),
      description: f.description.trim(),
      price: Number(f.price),
      image_url: orNull(f.image_url),
      position: Number(f.position),
      tags: f.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    };
    void run(async () => {
      if (item)
        await client.put("/api/catalog/products/{id}", body, { params: { id: item.product_id } });
      else await client.post("/api/catalog/products", body);
      await onDone();
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField label="Nombre" required maxLength={120} {...text("name")} />
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="Precio (USD)"
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          required
          {...text("price")}
        />
        <SelectField label="Categoría" {...text("category_id")}>
          {categories.map((c) => (
            <option key={c.category_id} value={c.category_id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      </div>
      <TextArea label="Descripción" maxLength={500} {...text("description")} />
      <TextField
        label="Dirección de la foto (opcional)"
        type="url"
        placeholder="https://"
        {...text("image_url")}
      />
      <TextField
        label="Etiquetas (opcional)"
        hint="Separadas por comas: vegetariano, picante"
        {...text("tags")}
      />
      <TextField label="Orden" type="number" min={0} required {...text("position")} />
      <Switch
        label="Disponible"
        checked={f.is_available}
        onChange={(is_available) => setF((x) => ({ ...x, is_available }))}
      />
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="flex justify-between gap-3">
        <Button type="submit" busy={busy}>
          Guardar producto
        </Button>
        {item && (
          <DeleteButton
            busy={busy}
            onDelete={() =>
              void run(async () => {
                await client.delete("/api/catalog/products/{id}", {
                  params: { id: item.product_id },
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
