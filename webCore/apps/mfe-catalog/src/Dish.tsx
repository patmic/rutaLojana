import { money, whatsappUrl, type Product, type Rating } from "@localidad/api-sdk";
import { Button, buttonClass, cx, Photo, Sheet, Stars, Stepper } from "@localidad/design-system";
import type { SiteSession } from "@localidad/site-kit";
import { MessageCircle, Plus, RefreshCcw, Rotate3d } from "lucide-react";
import { useState } from "react";

interface Props {
  product: Product;
  session: SiteSession;
  onOpen: (p: Product) => void;
  /** Con opciones, sumar pregunta primero cómo lo quiere. */
  onChoose: (p: Product) => void;
}

const price = (p: Product) => (p.price === null ? "Consultar" : money(p.price, p.currency));

/** Sumar de un toque. El número dice cuántos van ya en el pedido. */
function Add({
  product: p,
  session,
  onChoose,
  className,
}: Omit<Props, "onOpen"> & { className?: string }) {
  const { contact_phone } = session.site;
  const round = cx(
    "press grid size-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary",
    className,
  );
  if (p.price === null)
    return contact_phone ? (
      <a
        href={whatsappUrl(contact_phone, `Hola, ¿qué precio tiene ${p.name}?`)}
        target="_blank"
        rel="noreferrer"
        aria-label={`Preguntar el precio de ${p.name} por WhatsApp`}
        onClick={() => session.demand("whatsapp")}
        className={round}
      >
        <MessageCircle aria-hidden="true" className="size-5" />
      </a>
    ) : null;
  if (!session.has("orders")) return null;
  const quantity = session.quantityOf(p.product_id);
  return (
    <button
      type="button"
      aria-label={
        quantity ? `Agregar otro ${p.name}. Llevas ${quantity}` : `Agregar ${p.name} al pedido`
      }
      onClick={() => (p.options.length > 0 ? onChoose(p) : session.add(p))}
      className={round}
    >
      {quantity > 0 ? (
        <span
          key={quantity}
          className="text-lg font-bold tabular-nums transition-[scale] duration-300 ease-ui starting:scale-160 motion-reduce:transition-none"
        >
          {quantity}
        </span>
      ) : (
        <Plus aria-hidden="true" className="size-5.5" strokeWidth={2.5} />
      )}
    </button>
  );
}

/**
 * Un plato con su foto de borde a borde y el nombre encima. El botón de la esquina le
 * da la vuelta: la foto se oscurece y dice qué lleva. Tocar la foto abre todo.
 */
export function DishPhoto(props: Props & { rating?: Rating }) {
  const { product: p, session, onOpen, rating } = props;
  const [turned, setTurned] = useState(false);
  const about = !!p.description || p.ingredients.length > 0;
  return (
    <li className="dish-photo relative overflow-hidden text-white">
      <div className="unveil aspect-[5/4] overflow-hidden bg-ink/10">
        <Photo
          url={p.image_url!}
          alt=""
          sizes="100vw"
          className={cx(
            "size-full object-cover transition-[scale] duration-700 ease-ui motion-reduce:transition-none",
            turned && "scale-106",
          )}
        />
      </div>
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-t from-black/88 via-black/25 via-55% to-transparent"
      />
      {about && (
        <div
          id={`reverso-${p.product_id}`}
          aria-hidden={!turned}
          className="dish-back absolute inset-0 bg-black/82 px-4 pt-3"
          data-on={turned || undefined}
        >
          <p className="flex h-11 items-center pl-13 font-heading text-[1.2rem] leading-none">
            {p.ingredients.length > 0 ? "Qué lleva" : "Qué es"}
          </p>
          {p.description && (
            <p className="mt-2 line-clamp-3 text-pretty text-[1.05rem] leading-snug">
              {p.description}
            </p>
          )}
          {p.ingredients.length > 0 && (
            <ul className="mt-2.5 flex max-h-[4.15rem] flex-wrap gap-1.5 overflow-hidden text-[0.9rem] leading-none">
              {p.ingredients.map((name) => (
                <li key={name} className="rounded-full border border-white/45 px-2.5 py-1.5">
                  {name}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-4">
        <button
          type="button"
          onClick={() => {
            session.demand("product", p.name);
            onOpen(p);
          }}
          className="min-w-0 flex-1 text-left after:absolute after:inset-0"
        >
          <h4 className="line-clamp-2 font-heading text-[clamp(1.4rem,6.6vw,1.9rem)] leading-[1]">
            {p.name}
          </h4>
          <span className="mt-1.5 flex items-center gap-3 text-[1.1rem] font-semibold tabular-nums">
            {price(p)}
            {rating && (
              <Stars
                average={rating.average}
                count={rating.count}
                className="text-[0.95rem] [&_.text-muted]:text-white/85"
              />
            )}
          </span>
        </button>
        <Add {...props} className="relative z-1" />
      </div>
      {about && (
        <button
          type="button"
          aria-expanded={turned}
          aria-controls={`reverso-${p.product_id}`}
          aria-label={turned ? `Volver a la foto de ${p.name}` : `Ver qué lleva ${p.name}`}
          onClick={() => {
            if (!turned) session.demand("product", p.name);
            setTurned(!turned);
          }}
          className="press absolute left-3 top-3 z-2 grid size-11 place-items-center rounded-full bg-black/55 text-white"
        >
          <RefreshCcw
            aria-hidden="true"
            className={cx(
              "size-5.5 transition-[rotate] duration-500 ease-ui motion-reduce:transition-none",
              turned && "-rotate-180",
            )}
          />
        </button>
      )}
    </li>
  );
}

/** Un plato sin foto: un renglón, como en una carta impresa. */
export function DishRow(props: Props) {
  const { product: p, session, onOpen } = props;
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-line py-3.5">
      <button
        type="button"
        onClick={() => {
          session.demand("product", p.name);
          onOpen(p);
        }}
        className="min-w-0 text-left after:absolute after:inset-0"
      >
        <h4 className="font-heading text-[1.25rem] leading-[1.08]">{p.name}</h4>
        {p.description && (
          <p className="mt-1 line-clamp-2 text-[0.95rem] leading-snug text-muted">
            {p.description}
          </p>
        )}
        <span className="mt-1.5 block font-bold tabular-nums">{price(p)}</span>
      </button>
      <Add {...props} className="relative z-1" />
    </li>
  );
}

/** Todo lo de un plato: foto, qué lleva, 3D y cuántos. */
export function DishSheet({
  product: p,
  session,
  ratings,
  onChoose,
  on3d,
  onClose,
}: {
  product: Product | undefined;
  session: SiteSession;
  ratings?: Rating[];
  onChoose: (p: Product) => void;
  on3d: (p: Product) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!p} title={p?.name ?? ""} onClose={onClose}>
      {p && (
        <Detail
          product={p}
          session={session}
          rating={ratings?.find((r) => r.product_id === p.product_id)}
          onChoose={onChoose}
          on3d={on3d}
          onClose={onClose}
        />
      )}
    </Sheet>
  );
}

function Detail({
  product: p,
  session,
  rating,
  onChoose,
  on3d,
  onClose,
}: {
  product: Product;
  session: SiteSession;
  rating?: Rating;
  onChoose: (p: Product) => void;
  on3d: (p: Product) => void;
  onClose: () => void;
}) {
  const { contact_phone } = session.site;
  const line = session.cart.find(
    (l) => l.product_id === p.product_id && l.key === `${p.product_id}|`,
  );
  const main = buttonClass("primary", "md", "press flex-1");
  return (
    <div className="grid grid-cols-1 gap-4 pb-1">
      {p.image_url && (
        <Photo
          url={p.image_url}
          alt={p.name}
          sizes="(min-width: 640px) 32rem, 100vw"
          className="aspect-[4/3] max-h-[38dvh] w-full rounded-[min(var(--rl-radius),1.25rem)] object-cover"
        />
      )}
      {rating && <Stars average={rating.average} count={rating.count} className="text-base" />}
      {p.description && <p className="text-pretty text-[1.1rem] leading-snug">{p.description}</p>}
      {p.ingredients.length > 0 && (
        <div>
          <h3 className="mb-2 text-[1.2rem] leading-tight">Qué lleva</h3>
          <ul className="grid grid-cols-2 gap-x-5 border-t border-line">
            {p.ingredients.map((name) => (
              <li key={name} className="border-b border-line py-2">
                {name}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="sticky bottom-0 -mx-4 flex items-center gap-3 border-t border-line bg-surface px-4 pt-3">
        <span className="shrink-0 text-[1.35rem] font-bold leading-none tabular-nums">
          {price(p)}
        </span>
        {p.model_url && (
          <Button variant="secondary" onClick={() => on3d(p)}>
            <Rotate3d aria-hidden="true" className="size-5" /> 3D
          </Button>
        )}
        {p.price === null ? (
          contact_phone && (
            <a
              href={whatsappUrl(contact_phone, `Hola, ¿qué precio tiene ${p.name}?`)}
              target="_blank"
              rel="noreferrer"
              onClick={() => session.demand("whatsapp")}
              className={main}
            >
              <MessageCircle aria-hidden="true" className="size-5" /> Preguntar
            </a>
          )
        ) : !session.has("orders") ? null : line && p.options.length === 0 ? (
          <div className="ml-auto">
            <Stepper
              label={`Cantidad de ${p.name}`}
              value={line.quantity}
              min={0}
              max={99}
              onChange={(n) => session.setLine(line.key, n)}
            />
          </div>
        ) : (
          <button
            type="button"
            className={main}
            onClick={() => {
              if (p.options.length > 0) {
                onClose();
                onChoose(p);
              } else session.add(p);
            }}
          >
            <Plus aria-hidden="true" className="size-5" /> Agregar
          </button>
        )}
      </div>
    </div>
  );
}
