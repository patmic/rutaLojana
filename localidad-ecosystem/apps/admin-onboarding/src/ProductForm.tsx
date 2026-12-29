import type { ApiClient, Category, Product, ProductInput, ProductOption } from "@localidad/api-sdk";
import {
  Button,
  Notice,
  SelectField,
  Switch,
  TextArea,
  TextField,
  toast,
  useAction,
  useReadOnly,
} from "@localidad/design-system";
import { Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { placeKey, type Place } from "@localidad/site-kit";
import { MediaField } from "./media";
import { DeleteButton } from "./shared";

export const productInput = ({
  category_id,
  name,
  description,
  price,
  image_url,
  tags,
  position,
  is_available,
  options,
  ingredients,
  model_url,
  image_credit,
  absent_at,
}: Product): ProductInput => ({
  category_id,
  name,
  description,
  price,
  image_url,
  tags,
  position,
  is_available,
  options,
  ingredients,
  model_url,
  image_credit,
  absent_at,
});

const words = (s: string) =>
  s
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

export function ProductForm({
  client,
  item,
  category,
  categories,
  places,
  next,
  onDone,
}: {
  client: ApiClient;
  places: Place[];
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
    price: item?.price != null ? String(item.price) : "",
    tags: item?.tags.join(", ") ?? "",
    ingredients: item?.ingredients.join(", ") ?? "",
    position: String(item?.position ?? next),
  });
  const [ask, setAsk] = useState(item ? item.price === null : false);
  const [image, setImage] = useState(item?.image_url ?? null);
  const [model, setModel] = useState(item?.model_url ?? null);
  const [options, setOptions] = useState<ProductOption[]>(item?.options ?? []);
  const [available, setAvailable] = useState(item?.is_available ?? true);
  const [absent, setAbsent] = useState(item?.absent_at ?? []);
  const { busy, error, run } = useAction();
  const text = (key: keyof typeof f) => ({
    value: f[key],
    onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [key]: e.target.value })),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body: ProductInput = {
      category_id: f.category_id,
      name: f.name.trim(),
      description: f.description.trim(),
      price: ask ? null : Number(f.price),
      image_url: image,
      image_credit: image === item?.image_url ? item?.image_credit : "",
      model_url: model,
      tags: words(f.tags),
      ingredients: words(f.ingredients),
      options,
      position: Number(f.position),
      is_available: available,
      absent_at: absent,
    };
    void run(async () => {
      if (item)
        await client.put("/api/catalog/products/{id}", body, { params: { id: item.product_id } });
      else await client.post("/api/catalog/products", body);
      toast("Producto guardado");
      await onDone();
    });
  };
  return (
    <form onSubmit={submit} className="grid gap-5">
      <MediaField client={client} kind="photo" label="Foto" value={image} onChange={setImage} />
      <TextField label="Nombre" required maxLength={120} {...text("name")} />
      <TextArea
        label="Descripción"
        placeholder="Qué es y con qué viene, en una frase"
        rows={2}
        maxLength={500}
        {...text("description")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <TextField
            label="Precio en dólares"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            required={!ask}
            disabled={ask}
            {...text("price")}
          />
          <Switch label="Mejor que lo consulten" checked={ask} onChange={setAsk} />
        </div>
        <SelectField label="Categoría" {...text("category_id")}>
          {categories.map((c) => (
            <option key={c.category_id} value={c.category_id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      </div>
      <TextField
        label="Qué lleva"
        hint="Separado por comas. Tus clientes lo ven al girar la foto."
        placeholder="Verde, queso, huevo"
        {...text("ingredients")}
      />
      <OptionsEditor value={options} onChange={setOptions} />
      <details className="rounded-control border border-line px-4">
        <summary className="flex min-h-12 cursor-pointer items-center font-semibold">
          Más detalles: 3D, etiquetas y orden
        </summary>
        <div className="grid gap-4 pb-4">
          <MediaField
            client={client}
            kind="model"
            label="Modelo 3D"
            value={model}
            onChange={setModel}
          />
          <TextField
            label="Etiquetas"
            hint="Separadas por comas: vegetariano, picante"
            {...text("tags")}
          />
          <TextField
            label="Orden dentro de la categoría"
            type="number"
            min={0}
            required
            {...text("position")}
          />
        </div>
      </details>
      <Switch label="Hay hoy" checked={available} onChange={setAvailable} />
      {places.length > 1 && available && (
        <fieldset className="grid gap-1 rounded-control bg-ink/5 p-3">
          <legend className="float-left mb-1 text-sm font-semibold">Dónde hay</legend>
          {places.map((p) => (
            <Switch
              key={p.id ?? ""}
              label={p.name}
              checked={!absent.includes(placeKey(p.id))}
              onChange={(on) =>
                setAbsent((x) => [
                  ...x.filter((k) => k !== placeKey(p.id)),
                  ...(on ? [] : [placeKey(p.id)]),
                ])
              }
            />
          ))}
        </fieldset>
      )}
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

/** Preguntas que se le hacen al cliente: término, acompañante, extras. */
function OptionsEditor({
  value,
  onChange,
}: {
  value: ProductOption[];
  onChange: (o: ProductOption[]) => void;
}) {
  const set = (i: number, o: Partial<ProductOption>) =>
    onChange(value.map((x, k) => (k === i ? { ...x, ...o } : x)));
  const readOnly = useReadOnly();
  const remove = "grid size-11 shrink-0 place-items-center rounded-full hover:bg-ink/5";
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-sm font-semibold">Opciones para el cliente</legend>
      {value.map((o, i) => (
        <div key={i} className="grid gap-3 rounded-control bg-ink/5 p-3">
          <div className="flex items-end gap-2">
            <TextField
              label="Pregunta"
              placeholder="Término"
              required
              maxLength={60}
              fieldClass="flex-1"
              value={o.name}
              onChange={(e) => set(i, { name: e.target.value })}
            />
            <button
              type="button"
              aria-label={`Quitar la pregunta ${o.name}`}
              className={remove}
              disabled={readOnly}
              onClick={() => onChange(value.filter((_, k) => k !== i))}
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          {o.choices.map((c, j) => {
            const setChoice = (next: Partial<typeof c>) =>
              set(i, { choices: o.choices.map((x, k) => (k === j ? { ...x, ...next } : x)) });
            return (
              <div key={j} className="flex items-end gap-2">
                <TextField
                  label={j === 0 ? "Respuestas" : ""}
                  aria-label={`Respuesta ${j + 1}`}
                  required
                  maxLength={60}
                  fieldClass="flex-1"
                  value={c.name}
                  onChange={(e) => setChoice({ name: e.target.value })}
                />
                <TextField
                  label={j === 0 ? "Suma $" : ""}
                  aria-label={`Cuánto suma la respuesta ${j + 1}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  required
                  fieldClass="w-24"
                  value={c.price}
                  onChange={(e) => setChoice({ price: Number(e.target.value) })}
                />
                <button
                  type="button"
                  aria-label={`Quitar la respuesta ${c.name}`}
                  className={remove}
                  disabled={readOnly || o.choices.length === 1}
                  onClick={() => set(i, { choices: o.choices.filter((_, k) => k !== j) })}
                >
                  <X aria-hidden="true" className="size-5" />
                </button>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => set(i, { choices: [...o.choices, { name: "", price: 0 }] })}
            >
              <Plus aria-hidden="true" className="size-4" /> Respuesta
            </Button>
            <Switch
              label="Es obligatoria"
              checked={o.required}
              onChange={(required) => set(i, { required })}
            />
            <label className="flex items-center gap-2">
              Puede elegir
              <select
                value={o.max}
                onChange={(e) => set(i, { max: Number(e.target.value) })}
                className="min-h-11 rounded-control border border-line bg-surface px-2"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "una" : `hasta ${n}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        className="justify-self-start"
        onClick={() =>
          onChange([
            ...value,
            { name: "", required: false, max: 1, choices: [{ name: "", price: 0 }] },
          ])
        }
      >
        <Plus aria-hidden="true" className="size-4" /> Agregar pregunta
      </Button>
    </fieldset>
  );
}
