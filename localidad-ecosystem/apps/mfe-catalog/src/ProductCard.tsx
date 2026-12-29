import { money, whatsappUrl, type Product, type Rating } from "@localidad/api-sdk";
import { Button, buttonClass, cx, Photo, Stars, Stepper } from "@localidad/design-system";
import type { SiteSession } from "@localidad/site-kit";
import { Leaf, MessageCircle, Plus, Rotate3d, Undo2 } from "lucide-react";
import { useState } from "react";

interface Props {
  product: Product;
  session: SiteSession;
  /** Sin este dato no se muestran estrellas. */
  ratings?: Rating[];
  /** Abre las opciones del plato. */
  onChoose: (p: Product) => void;
  on3d: (p: Product) => void;
}

/** Plato con foto. La tarjeta gira y al reverso están los ingredientes. */
export function PhotoCard({ product: p, session, ratings, onChoose, on3d }: Props) {
  const [flipped, setFlipped] = useState(false);
  const chip =
    "inline-flex min-h-11 items-center gap-2 rounded-full bg-black/65 px-4 text-sm font-semibold text-white transition-transform duration-150 ease-ui active:scale-[0.97]";
  return (
    <article className="flip h-full" data-flipped={flipped || undefined}>
      <div className="flip-inner h-full">
        <div
          inert={flipped}
          className="flip-face flex flex-col overflow-hidden rounded-card border border-line bg-surface"
        >
          <div className="relative aspect-4/3">
            <Photo
              url={p.image_url!}
              alt={p.name}
              sizes="(min-width: 1024px) 26rem, (min-width: 640px) 50vw, 100vw"
              className="absolute inset-0 size-full object-cover"
            />
            <div className="absolute inset-x-3 bottom-3 flex flex-wrap gap-2">
              {p.model_url && (
                <button type="button" className={chip} onClick={() => on3d(p)}>
                  <Rotate3d aria-hidden="true" className="size-5" /> Ver en 3D
                </button>
              )}
              {p.ingredients.length > 0 && (
                <button
                  type="button"
                  className={chip}
                  onClick={() => {
                    session.demand("product", p.name);
                    setFlipped(true);
                  }}
                >
                  <Leaf aria-hidden="true" className="size-5" /> Qué lleva
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-1 flex-col gap-1 p-4">
            <h4 className="font-heading text-xl font-bold leading-snug">{p.name}</h4>
            <DishStars id={p.product_id} ratings={ratings} />
            {p.description && <p className="text-muted">{p.description}</p>}
            <Tags tags={p.tags} />
            <div className="mt-auto flex min-h-12 flex-wrap items-center justify-between gap-3 pt-3">
              <Price product={p} session={session} />
              <Buy product={p} session={session} onChoose={onChoose} />
            </div>
          </div>
        </div>
        <div
          inert={!flipped}
          className="flip-face flip-back flex flex-col rounded-card bg-primary p-5 text-on-primary"
        >
          <h4 className="font-heading text-xl font-bold leading-snug">{p.name} lleva</h4>
          <ul className="my-4 grid flex-1 auto-rows-min content-start gap-x-4 gap-y-2 text-lg leading-snug [grid-template-columns:repeat(auto-fit,minmax(8.5rem,1fr))]">
            {p.ingredients.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setFlipped(false)}
            className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-on-primary font-semibold text-primary transition-transform duration-150 ease-ui active:scale-[0.97]"
          >
            <Undo2 aria-hidden="true" className="size-5" /> Volver al plato
          </button>
        </div>
      </div>
      {p.image_credit && <p className="sr-only">Foto: {p.image_credit}</p>}
    </article>
  );
}

/** Plato sin foto: un renglón, como en una carta impresa. */
export function Row({ product: p, session, ratings, onChoose, on3d }: Props) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-x-6">
      <div>
        <h4 className="font-heading text-xl font-bold leading-snug">{p.name}</h4>
        <DishStars id={p.product_id} ratings={ratings} />
        {p.description && <p className="max-w-prose text-muted">{p.description}</p>}
        {p.ingredients.length > 0 && (
          <p className="text-muted">Lleva {p.ingredients.join(", ").toLowerCase()}.</p>
        )}
        <Tags tags={p.tags} />
      </div>
      <Price product={p} session={session} />
      <div className="col-span-2 flex flex-wrap items-center justify-end gap-2 sm:col-span-1">
        {p.model_url && (
          <Button variant="secondary" onClick={() => on3d(p)}>
            <Rotate3d aria-hidden="true" className="size-5" /> Ver en 3D
          </Button>
        )}
        <Buy product={p} session={session} onChoose={onChoose} />
      </div>
    </li>
  );
}

function DishStars({ id, ratings }: { id: string; ratings?: Rating[] }) {
  // Sin votos no hay nada que contar: el renglón queda limpio.
  const r = ratings?.find((x) => x.product_id === id);
  if (!r) return null;
  return <Stars average={r.average} count={r.count} />;
}

function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return <p className="text-sm font-semibold first-letter:uppercase">{tags.join(", ")}</p>;
}

/** Sin precio publicado basta el botón para preguntarlo. */
function Price({ product: p, session }: { product: Product; session: SiteSession }) {
  if (p.price === null && session.site.contact_phone) return null;
  return p.price === null ? (
    <span className="font-semibold text-muted">Precio en el local</span>
  ) : (
    <span className="text-xl font-bold tabular-nums">{money(p.price, p.currency)}</span>
  );
}

function Buy({ product: p, session, onChoose }: Omit<Props, "on3d" | "ratings">) {
  const { contact_phone } = session.site;
  if (p.price === null)
    return (
      contact_phone && (
        <a
          href={whatsappUrl(contact_phone, `Hola, ¿qué precio tiene ${p.name}?`)}
          target="_blank"
          rel="noreferrer"
          onClick={() => session.demand("whatsapp")}
          className={buttonClass("secondary", "md", "flex-1")}
        >
          <MessageCircle aria-hidden="true" className="size-5" /> Preguntar precio
        </a>
      )
    );
  if (!session.has("orders")) return null;

  const quantity = session.quantityOf(p.product_id);
  const line = session.cart.find(
    (l) => l.product_id === p.product_id && l.key === `${p.product_id}|`,
  );
  // Sin opciones se suma aquí mismo; con opciones, cada elección es otra línea.
  if (p.options.length === 0 && line)
    return (
      <Stepper
        label={`Cantidad de ${p.name}`}
        value={line.quantity}
        min={0}
        max={99}
        onChange={(n) => session.setLine(line.key, n)}
      />
    );
  return (
    <Button
      onClick={() => (p.options.length > 0 ? onChoose(p) : session.add(p))}
      aria-label={`Agregar ${p.name} al pedido`}
      className={cx("min-w-32", quantity > 0 && "pr-3")}
    >
      <Plus aria-hidden="true" className="size-5" /> Agregar
      {quantity > 0 && (
        <span className="grid min-w-7 place-items-center rounded-full bg-on-primary px-1.5 text-sm tabular-nums text-primary">
          {quantity}
        </span>
      )}
    </Button>
  );
}
