import type { ApiClient, Order, OwnRating } from "@localidad/api-sdk";
import {
  Button,
  Confirm,
  Notice,
  Sheet,
  StarInput,
  TextArea,
  toast,
  useAction,
} from "@localidad/design-system";
import { RATED_EVENT, read, write, type SiteSession } from "@localidad/site-kit";
import { PlaceRecall } from "@localidad/viewer-kit";
import { ChevronDown, Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface Props {
  order: Order;
  session: SiteSession;
  mine: OwnRating[];
  client: ApiClient;
  onRated: () => Promise<void>;
}

const serviceOf = (mine: OwnRating[], order: Order) =>
  mine.find((r) => r.order_id === order.order_id)?.stars;
const placeOf = (mine: OwnRating[]) => mine.find((r) => !r.product_id && !r.order_id);

/** Solo lo de hace poco se ofrece solo: nadie califica la comida del mes pasado. */
const FRESH = 24 * 3_600_000;
const askedKey = (tenant: string) => `rl:calificar:${tenant}`;

/** Al pie de un pedido pagado. La primera vez, se abre solo. */
export function Rate({ first, ...props }: Props & { /** El más reciente. */ first: boolean }) {
  const { order, mine, session } = props;
  const [open, setOpen] = useState(false);
  /** Cada vez que se abre empieza por el primer paso. */
  const [times, setTimes] = useState(0);
  const show = () => {
    setTimes((n) => n + 1);
    setOpen(true);
  };
  /** Quien pidió con solo su nombre entra primero: el pedido pasa a su cuenta. */
  const ask = async () => {
    if (await session.requireCustomer("Entra para calificar tu pedido.")) show();
  };
  const box = useRef<HTMLDivElement>(null);
  const rated = serviceOf(mine, order) !== undefined;

  useEffect(() => {
    const key = askedKey(session.tenantId);
    const fresh = Date.now() - Date.parse(order.paid_at ?? "") < FRESH;
    if (!first || rated || !session.customer || !fresh || read<string>(key) === order.order_id)
      return;
    // El pedido está montado antes de abrirlo: se ofrece cuando la persona ya lo está viendo.
    const offer = () => {
      const el = box.current;
      if (!el || el.closest("[inert]") || !el.getClientRects().length) return;
      if (document.querySelector("dialog[open]")) return;
      clearInterval(timer);
      write(key, order.order_id);
      show();
    };
    const timer = setInterval(offer, 700);
    return () => clearInterval(timer);
  }, [first, rated, session.customer, order.order_id, order.paid_at, session.tenantId]);

  return (
    <div ref={box} className="mt-1 border-t border-line pt-3">
      <Button variant={rated ? "ghost" : "secondary"} onClick={() => void ask()}>
        <Star aria-hidden="true" className="size-5" />
        {rated ? "Cambiar mi calificación" : "Calificar"}
      </Button>
      {times > 0 && <RateSheet key={times} {...props} open={open} onClose={() => setOpen(false)} />}
    </div>
  );
}

const titles = ["¿Qué tal la comida?", "¿Y el local?", "¿Cómo te trataron?"];

/**
 * Tres pasos cortos: los platos, el local y el trato. Cada estrella se guarda al tocarla, así
 * que se puede dejar en cualquier momento. La X lo deja para después; tocar fuera pregunta.
 */
function RateSheet({
  order,
  session,
  mine,
  client,
  onRated,
  open,
  onClose,
}: Props & { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const { busy, error, run } = useAction();
  const business = session.site.display_name;
  const own = placeOf(mine);
  const [text, setText] = useState(own?.comment ?? "");
  const service = serviceOf(mine, order);
  // Un plato con distintas opciones es más de una línea, y se califica una vez.
  const dishes = [...new Map(order.items.map((i) => [i.product_id, i.name])).entries()];
  const save = (body: OwnRating, then?: () => void) =>
    void run(async () => {
      await client.put("/api/orders/mine/ratings", body);
      await onRated();
      dispatchEvent(new Event(RATED_EVENT));
      then?.();
    });
  const next = () => {
    const comment = text.trim();
    if (step === 1 && own && comment !== (own.comment ?? ""))
      return save({ product_id: null, stars: own.stars, comment }, () => setStep(2));
    setStep(step + 1);
  };
  const team = [
    ["Mesero", order.served_by],
    ["Cocina", order.cooked_by],
    ["Despacho", order.dispatched_by],
  ].filter(([, name]) => name);

  return (
    <Sheet
      open={open}
      title={titles[step]!}
      autosave={step !== 1}
      leave="Tu comentario todavía no se envió."
      onOutside={() => setLeaving(true)}
      onClose={onClose}
    >
      <div className="grid grid-cols-1 gap-5">
        <div>
          <p className="text-sm text-muted">Paso {step + 1} de 3</p>
          <span aria-hidden="true" className="mt-1.5 grid grid-cols-3 gap-1.5">
            {titles.map((t, i) => (
              <span
                key={t}
                className={`h-1.5 rounded-full transition-colors duration-300 ${i <= step ? "bg-primary" : "bg-line"}`}
              />
            ))}
          </span>
        </div>

        {step === 0 && (
          <ul className="grid gap-3">
            {dishes.map(([id, name]) => (
              <li key={id} className="grid justify-items-start gap-0.5">
                <span className="text-lg font-semibold">{name}</span>
                <StarInput
                  label={name}
                  value={mine.find((r) => r.product_id === id)?.stars}
                  disabled={busy}
                  onChange={(stars) => save({ product_id: id, stars })}
                />
              </li>
            ))}
          </ul>
        )}

        {step === 1 && (
          <>
            <div className="grid justify-items-start gap-0.5">
              <span className="text-lg font-semibold">{business}</span>
              <StarInput
                label={business}
                value={own?.stars}
                disabled={busy}
                onChange={(stars) => save({ product_id: null, stars })}
              />
            </div>
            {session.has("reservations") && (
              <PlaceRecall client={client} location={order.location_id} table={order.table_label} />
            )}
            {own && (
              <TextArea
                label={
                  own.stars >= 4 ? "¿Qué te gustó? (opcional)" : "¿Qué debería mejorar? (opcional)"
                }
                hint="Solo lo lee el negocio, sin tu nombre."
                rows={3}
                maxLength={500}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            )}
          </>
        )}

        {step === 2 && (
          <>
            <div className="grid justify-items-start gap-0.5">
              <span className="text-lg font-semibold">Trato del personal</span>
              <StarInput
                label="el trato del personal"
                value={service}
                disabled={busy}
                onChange={(stars) => save({ product_id: null, order_id: order.order_id, stars })}
              />
            </div>
            {team.length > 0 && (
              <details className="group rounded-control border border-line">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold [&::-webkit-details-marker]:hidden">
                  Ver quién te atendió
                  <ChevronDown
                    aria-hidden="true"
                    className="size-5 transition-transform duration-200 group-open:rotate-180"
                  />
                </summary>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-4 pb-4">
                  {team.map(([part, name]) => (
                    <div key={part} className="contents">
                      <dt className="text-muted">{part}</dt>
                      <dd className="font-semibold [overflow-wrap:anywhere]">{name}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
          </>
        )}

        {error && <Notice tone="bad">{error}</Notice>}
        <div className="grid gap-2">
          {step < 2 ? (
            <Button className="min-h-14 text-lg" busy={busy} onClick={next}>
              Siguiente
            </Button>
          ) : (
            <Button
              className="min-h-14 text-lg"
              busy={busy}
              onClick={() => {
                if (service || own) toast("Gracias por tu calificación");
                onClose();
              }}
            >
              Terminar
            </Button>
          )}
          {step < 2 && (
            <Button variant="ghost" disabled={busy} onClick={onClose}>
              Más tarde
            </Button>
          )}
        </div>
      </div>
      <Confirm
        open={leaving}
        title="¿Lo dejas para más tarde?"
        no="Seguir calificando"
        yes="Más tarde"
        onNo={() => setLeaving(false)}
        onYes={() => {
          setLeaving(false);
          onClose();
        }}
      >
        Lo que ya marcaste queda guardado. Lo demás te espera en tu pedido.
      </Confirm>
    </Sheet>
  );
}
