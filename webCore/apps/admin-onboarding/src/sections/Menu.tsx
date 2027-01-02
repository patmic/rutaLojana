import { money, smallUrl, type ApiClient, type Category, type Product } from "@localidad/api-sdk";
import {
  Button,
  ChoiceGroup,
  Confirm,
  Empty,
  LoadError,
  Notice,
  SelectField,
  Sheet,
  Skeleton,
  Switch,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import { atPlace, placeKey, read, write, type Place } from "@localidad/site-kit";
import { Box, Copy, Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { PlaceField, tenantPlaces } from "../places";
import { ProductForm, productInput } from "../ProductForm";
import { DeleteButton, Panel, Title, type SectionProps } from "../shared";

type Editing =
  | { kind: "category"; item?: Category }
  | { kind: "product"; item?: Product; category?: string }
  | { kind: "copy" };

export function Menu({ client, tenant }: SectionProps) {
  const places = tenantPlaces(tenant);
  const many = places.length > 1;
  // Cada local tiene su menú, y aquí se arma uno a la vez. Se recuerda cuál.
  const key = `rl:menu-local:${tenant.tenant_id}`;
  const [at, setAt] = useState(
    () => places.find((p) => placeKey(p.id) === read<string>(key))?.id ?? null,
  );
  const place = places.find((p) => p.id === at) ?? places[0]!;
  const data = useAsync(
    async () => {
      const [categories, products] = await Promise.all([
        client.get("/api/catalog/categories", atPlace(at)),
        client.get("/api/catalog/products", atPlace(at)),
      ]);
      return { categories, products };
    },
    [client, at],
    true,
  );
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
  const change = (p: Product, now: Pick<Product, "is_available">) =>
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
            {many && categories.length > 0 && (
              <Button variant="secondary" onClick={() => setEditing({ kind: "copy" })}>
                <Copy aria-hidden="true" className="size-5" /> Copiar menú
              </Button>
            )}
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
      {many && (
        <div className="grid gap-1 sm:max-w-sm">
          <PlaceField
            places={places}
            value={at}
            onChange={(id) => {
              setAt(id);
              write(key, placeKey(id));
            }}
          />
          <p className="text-sm text-muted">
            Cada local tiene su propio menú. Lo que cambies aquí no toca los demás.
          </p>
        </div>
      )}
      {categories.length === 0 && (
        <Empty title={many ? `${place.name} todavía no tiene menú` : "Tu menú está vacío"}>
          {many ? (
            <span className="mt-3 flex flex-wrap justify-center gap-2">
              <Button onClick={() => setEditing({ kind: "copy" })}>
                <Copy aria-hidden="true" className="size-5" /> Copiar el de otro local
              </Button>
              <Button variant="secondary" onClick={() => setEditing({ kind: "category" })}>
                Empezar de cero
              </Button>
            </span>
          ) : (
            "Crea primero una categoría, por ejemplo “Platos fuertes” o “Servicios”."
          )}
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
        title={
          editing?.kind === "category" && editing.item ? "Editar categoría" : "Nueva categoría"
        }
        onClose={close}
      >
        {editing?.kind === "category" && (
          <CategoryForm
            client={client}
            item={editing.item}
            place={at}
            next={categories.length}
            onDone={done}
          />
        )}
      </Sheet>
      <Sheet
        open={editing?.kind === "product"}
        title={editing?.kind === "product" && editing.item ? "Editar producto" : "Nuevo producto"}
        onClose={close}
        wide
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
      <Sheet
        open={editing?.kind === "copy"}
        title={`Copiar un menú a ${place.name}`}
        onClose={close}
      >
        {editing?.kind === "copy" && (
          <CopyMenu
            client={client}
            places={places}
            to={place}
            hasMenu={categories.length > 0}
            onDone={done}
          />
        )}
      </Sheet>
    </div>
  );
}

/** Trae el menú de otro local. Después cada uno sigue por su cuenta. */
function CopyMenu({
  client,
  places,
  to,
  hasMenu,
  onDone,
}: {
  client: ApiClient;
  places: Place[];
  to: Place;
  hasMenu: boolean;
  onDone: () => Promise<void>;
}) {
  const others = places.filter((p) => p.id !== to.id);
  const [from, setFrom] = useState(others[0]!.id);
  const [how, setHow] = useState<"add" | "replace">("add");
  const [sure, setSure] = useState(false);
  const { busy, error, run } = useAction();
  const name = others.find((p) => p.id === from)?.name;
  const replace = hasMenu && how === "replace";
  const copy = () =>
    void run(async () => {
      const { products } = await client.post("/api/catalog/copy", { from, to: to.id, replace });
      toast(products === 1 ? "Se copió 1 producto" : `Se copiaron ${products} productos`);
      await onDone();
    });
  return (
    <div className="grid gap-5">
      <SelectField
        label="¿De qué local lo copias?"
        value={from ?? ""}
        onChange={(e) => setFrom(e.target.value || null)}
      >
        {others.map((p) => (
          <option key={p.id ?? ""} value={p.id ?? ""}>
            {p.name}
          </option>
        ))}
      </SelectField>
      {hasMenu && (
        <ChoiceGroup<"add" | "replace">
          label="Qué hacer con el menú que ya tiene"
          columns={1}
          value={how}
          onChange={setHow}
          options={[
            {
              key: "add",
              label: "Agregar solo lo que falta",
              hint: `Lo que ya hay en ${to.name} se queda como está.`,
            },
            {
              key: "replace",
              label: "Reemplazar todo el menú",
              hint: `Se borra el de ${to.name} y queda igual al de ${name}.`,
            },
          ]}
        />
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button busy={busy} onClick={() => (replace ? setSure(true) : copy())}>
        Copiar el menú de {name}
      </Button>
      <Confirm
        open={sure}
        title={`¿Borrar el menú de ${to.name}?`}
        no="No, dejarlo"
        yes="Sí, reemplazarlo"
        onNo={() => setSure(false)}
        onYes={() => {
          setSure(false);
          copy();
        }}
      >
        Sus platos, precios y fotos se cambian por los de {name}. Esto no se puede deshacer.
      </Confirm>
    </div>
  );
}

function CategoryForm({
  client,
  item,
  place,
  next,
  onDone,
}: {
  client: ApiClient;
  item?: Category;
  /** El local donde se crea. */
  place: string | null;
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
      else await client.post("/api/catalog/categories", { ...body, location_id: place });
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
