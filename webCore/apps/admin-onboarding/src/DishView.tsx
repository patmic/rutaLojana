import { money, type MenuCategory, type Product } from "@localidad/api-sdk";
import { Button, cx, Empty, Photo } from "@localidad/design-system";
import { ProductOptions, type CartLine } from "@localidad/site-kit";
import { ArrowLeft, ChevronLeft, ChevronRight, Image, List, Plus } from "lucide-react";
import { useEffect } from "react";

export type DishLook = "lista" | "fotos";
type Choice = Pick<CartLine, "quantity" | "options" | "note">;

/** Lista para quien ya conoce los platos; fotos para enseñárselos al cliente. */
export function LookSwitch({
  value,
  onChange,
}: {
  value: DishLook;
  onChange: (v: DishLook) => void;
}) {
  const looks = [
    { key: "lista", label: "Lista", icon: List },
    { key: "fotos", label: "Fotos", icon: Image },
  ] as const;
  return (
    <div role="group" aria-label="Cómo ver la carta" className="flex rounded-full bg-ink/6 p-1">
      {looks.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className={cx(
            "press flex min-h-10 flex-1 items-center justify-center gap-2 rounded-full px-4 font-semibold",
            key === value && "bg-surface shadow-sm",
          )}
        >
          <Icon aria-hidden="true" className="size-5" /> {label}
        </button>
      ))}
    </div>
  );
}

const Count = ({ n, className }: { n: number; className?: string }) =>
  n > 0 && (
    <span
      className={cx(
        "grid min-w-8 place-items-center rounded-full bg-primary px-2 py-1 font-bold tabular-nums text-on-primary",
        className,
      )}
    >
      {n}
      <span className="sr-only"> en el pedido</span>
    </span>
  );

/** La carta para tomar un pedido. La foto enseña el plato; lo demás lo agrega. */
export function DishList({
  menu,
  look,
  inOrder,
  onAdd,
  onSee,
}: {
  menu: MenuCategory[];
  look: DishLook;
  inOrder: (id: string) => number;
  onAdd: (p: Product) => void;
  onSee: (p: Product) => void;
}) {
  if (menu.length === 0) return <Empty title="No hay platos con ese nombre" />;
  return menu.map((c) => (
    <section key={c.category_id}>
      <h3 className="mb-1.5 font-bold text-muted">{c.name}</h3>
      {look === "lista" ? (
        <ul className="divide-y divide-line">
          {c.products.map((p) => (
            <li key={p.product_id} className="flex items-center gap-3">
              <button
                type="button"
                aria-label={`Ver ${p.name}`}
                onClick={() => onSee(p)}
                className="press my-1.5 size-13 shrink-0 overflow-hidden rounded-xl bg-ink/6"
              >
                {p.image_url ? (
                  <Photo url={p.image_url} sizes="52px" className="size-full object-cover" />
                ) : (
                  <Image aria-hidden="true" className="mx-auto size-5 text-muted" />
                )}
              </button>
              <button
                type="button"
                aria-label={`Agregar ${p.name}`}
                onClick={() => onAdd(p)}
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3 text-left"
              >
                <Count n={inOrder(p.product_id)} />
                <span className="min-w-0 flex-1 font-semibold leading-tight">{p.name}</span>
                <span className="tabular-nums text-muted">{money(p.price!, p.currency)}</span>
                <Plus aria-hidden="true" className="size-6 shrink-0 text-primary" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {c.products.map((p) => (
            <li key={p.product_id} className="relative">
              <button
                type="button"
                aria-label={`Ver ${p.name}`}
                onClick={() => onSee(p)}
                className="press grid w-full gap-1.5 text-left"
              >
                <span className="grid aspect-square place-items-center overflow-hidden rounded-2xl bg-ink/6 text-muted">
                  {p.image_url ? (
                    <Photo
                      url={p.image_url}
                      sizes="(min-width: 640px) 14rem, 45vw"
                      className="size-full object-cover"
                    />
                  ) : (
                    "Sin foto"
                  )}
                </span>
                <span className="font-semibold leading-tight">{p.name}</span>
                <span className="tabular-nums text-muted">{money(p.price!, p.currency)}</span>
              </button>
              <Count n={inOrder(p.product_id)} className="absolute left-2 top-2 shadow-float" />
              <button
                type="button"
                aria-label={`Agregar ${p.name}`}
                onClick={() => onAdd(p)}
                className="press absolute right-2 top-2 grid size-12 place-items-center rounded-full bg-primary text-on-primary shadow-float"
              >
                <Plus aria-hidden="true" className="size-6" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  ));
}

/** Un plato en grande, para girar la pantalla y mostrárselo al cliente. */
export function DishView({
  dish: p,
  line,
  onSee,
  onAdd,
  onBack,
}: {
  dish: Product;
  /** Todos los de la carta, en orden: con las flechas se pasa de uno a otro. */
  line: Product[];
  onSee: (p: Product) => void;
  onAdd: (c: Choice) => void;
  onBack: () => void;
}) {
  const at = line.findIndex((x) => x.product_id === p.product_id);
  const [before, after] = [line[at - 1], line[at + 1]];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest("input, textarea")) return;
      const to = e.key === "ArrowLeft" ? before : e.key === "ArrowRight" ? after : undefined;
      if (to) onSee(to);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [before, after]);
  const arrow =
    "press absolute top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-surface/90 text-ink shadow-float";
  return (
    <div className="grid grid-cols-1 items-start gap-5 sm:grid-cols-2">
      <div className="grid gap-2">
        <div className="relative">
          <div className="grid aspect-square max-h-[52dvh] w-full place-items-center overflow-hidden rounded-card bg-ink/6 text-muted sm:max-h-none">
            {p.image_url ? (
              <Photo
                key={p.product_id}
                url={p.image_url}
                alt={p.name}
                sizes="(min-width: 640px) 24rem, 95vw"
                eager
                className="size-full object-cover transition-opacity duration-200 starting:opacity-0"
              />
            ) : (
              "Todavía sin foto"
            )}
          </div>
          {before && (
            <button
              type="button"
              aria-label={`Anterior: ${before.name}`}
              onClick={() => onSee(before)}
              className={cx(arrow, "left-2")}
            >
              <ChevronLeft aria-hidden="true" className="size-6" />
            </button>
          )}
          {after && (
            <button
              type="button"
              aria-label={`Siguiente: ${after.name}`}
              onClick={() => onSee(after)}
              className={cx(arrow, "right-2")}
            >
              <ChevronRight aria-hidden="true" className="size-6" />
            </button>
          )}
        </div>
        {/* Las de al lado llegan antes: al pasar no se ve un hueco. */}
        <div hidden>
          {[before, after].map(
            (x) =>
              x?.image_url && <Photo key={x.product_id} url={x.image_url} sizes="24rem" eager />,
          )}
        </div>
      </div>
      <div className="grid gap-4">
        <div>
          <h3 className="text-2xl font-bold leading-tight">{p.name}</h3>
          <p className="text-xl font-semibold tabular-nums">{money(p.price!, p.currency)}</p>
        </div>
        {p.description && <p className="text-lg leading-snug">{p.description}</p>}
        {p.ingredients.length > 0 && (
          <div>
            <h4 className="font-semibold">Qué lleva</h4>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {p.ingredients.map((i) => (
                <li key={i} className="rounded-full bg-ink/6 px-3 py-1">
                  {i}
                </li>
              ))}
            </ul>
          </div>
        )}
        {p.tags.length > 0 && <p className="text-muted">{p.tags.join(", ")}</p>}
        {!p.description && p.ingredients.length === 0 && (
          <p className="text-muted">
            Este plato no tiene descripción. La gerencia la escribe en Menú, y aquí ayuda a
            explicarlo.
          </p>
        )}
        <ProductOptions key={p.product_id} product={p} onAdd={onAdd} />
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft aria-hidden="true" className="size-5" /> Volver a la carta
        </Button>
      </div>
    </div>
  );
}
