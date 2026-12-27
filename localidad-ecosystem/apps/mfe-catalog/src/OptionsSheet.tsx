import { money, type ChosenOption, type Product, type ProductOption } from "@localidad/api-sdk";
import { Button, cx, Sheet, Stepper, TextField, toast } from "@localidad/design-system";
import type { SiteSession } from "@localidad/site-kit";
import { Check } from "lucide-react";
import { useState } from "react";

/** Término de la carne, acompañantes y extras, antes de sumar al pedido. */
export function OptionsSheet({
  product,
  session,
  onClose,
}: {
  product: Product | undefined;
  session: SiteSession;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!product} title={product?.name ?? ""} onClose={onClose}>
      {product && (
        <Options key={product.product_id} product={product} session={session} onDone={onClose} />
      )}
    </Sheet>
  );
}

function Options({
  product,
  session,
  onDone,
}: {
  product: Product;
  session: SiteSession;
  onDone: () => void;
}) {
  const [chosen, setChosen] = useState<ChosenOption[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const missing = product.options.find(
    (g) => g.required && !chosen.some((c) => c.group === g.name),
  );
  const unit = product.price! + chosen.reduce((n, c) => n + c.price, 0);

  const toggle = (group: ProductOption, name: string, price: number) => {
    const others = chosen.filter((c) => c.group !== group.name);
    const mine = chosen.filter((c) => c.group === group.name);
    const on = mine.some((c) => c.choice === name);
    const max = Math.max(group.max, 1);
    const next = on
      ? mine.filter((c) => c.choice !== name)
      : [...(max === 1 ? [] : mine), { group: group.name, choice: name, price }];
    if (next.length <= max) setChosen([...others, ...next]);
  };

  return (
    <div className="grid gap-6">
      {product.options.map((g) => {
        const full = chosen.filter((c) => c.group === g.name).length >= Math.max(g.max, 1);
        return (
          <fieldset key={g.name}>
            <legend className="mb-2 flex w-full items-baseline justify-between gap-3">
              <span className="text-lg font-bold">{g.name}</span>
              <span className="shrink-0 text-muted">
                {g.required ? "Elige uno" : g.max > 1 ? `Hasta ${g.max}` : "Opcional"}
              </span>
            </legend>
            <div className="grid gap-2">
              {g.choices.map((c) => {
                const on = chosen.some((x) => x.group === g.name && x.choice === c.name);
                return (
                  <button
                    key={c.name}
                    type="button"
                    aria-pressed={on}
                    disabled={!on && full && g.max > 1}
                    onClick={() => toggle(g, c.name, c.price)}
                    className={cx(
                      "flex min-h-14 items-center gap-3 rounded-control border px-4 text-left text-lg transition-[transform,background-color,border-color] duration-150 ease-ui active:scale-[0.985] disabled:opacity-45",
                      on ? "border-primary bg-primary text-on-primary" : "border-line",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cx(
                        "grid size-7 shrink-0 place-items-center rounded-full border-2",
                        on ? "border-current" : "border-line",
                      )}
                    >
                      {on && <Check className="size-5" />}
                    </span>
                    <span className="flex-1 font-semibold">{c.name}</span>
                    {c.price > 0 && (
                      <span className="tabular-nums">+{money(c.price, product.currency)}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </fieldset>
        );
      })}
      <TextField
        label="Algo que debamos saber (opcional)"
        placeholder="Sin cebolla, por favor"
        maxLength={300}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-line bg-surface px-4 py-3">
        <Stepper label="Cantidad" value={quantity} min={1} max={99} onChange={setQuantity} />
        <Button
          className="min-w-44 flex-1"
          disabled={!!missing}
          onClick={() => {
            session.add(product, { quantity, options: chosen, note: note.trim() });
            toast("Agregado a tu pedido");
            onDone();
          }}
        >
          {missing ? (
            `Falta: ${missing.name.replace(/[¿?]/g, "")}`
          ) : (
            <>
              Agregar{" "}
              <span className="tabular-nums">{money(unit * quantity, product.currency)}</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
