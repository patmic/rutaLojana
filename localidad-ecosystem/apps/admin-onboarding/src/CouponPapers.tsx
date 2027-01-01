import { runtimeConfig, type CouponBatch, type PrintedCard } from "@localidad/api-sdk";
import { Button, Notice, Tabs } from "@localidad/design-system";
import { Logo } from "@localidad/design-system/logo";
import { cardText, cardUrl } from "@localidad/site-kit";
import { Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { renderSVG } from "uqr";
import { worth } from "./Coupons";

/** Cuántos entran en una hoja A4, y cuántas ofertas se leen bien en cada tamaño. */
const sizes = {
  card: { label: "Tarjeta, 10 por hoja", sheet: 10, offers: 2 },
  flyer: { label: "Volante, 4 por hoja", sheet: 4, offers: 8 },
} as const;
type Size = keyof typeof sizes;

const day = new Intl.DateTimeFormat("es-EC", {
  timeZone: "America/Guayaquil",
  day: "numeric",
  month: "long",
  year: "numeric",
});

/** Los papeles de una tanda, listos para imprimir y recortar. */
export function CouponPapers({
  batch,
  cards,
  nameOf,
  agency,
}: {
  batch: CouponBatch;
  cards: PrintedCard[];
  nameOf: (tenant: string) => string;
  agency: boolean;
}) {
  const offers = Math.max(...cards.map((c) => c.offer_ids.length));
  const [size, setSize] = useState<Size>(offers > sizes.card.offers ? "flyer" : "card");
  // Al volver a imprimir no salen los que ya tienen dueño.
  const pending = useMemo(
    () =>
      cards
        .filter((c) => !c.claimed)
        .map((c) => {
          const url = cardUrl(new URL(runtimeConfig().portalUrl, location.href).href, c.code);
          const qr = renderSVG(url, { border: 0, ecc: "M" });
          return { ...c, qr: `data:image/svg+xml,${encodeURIComponent(qr)}` };
        }),
    [cards],
  );
  const businesses = new Set(batch.offers.map((o) => o.tenant_id));
  const paper = (c: (typeof pending)[number]) => {
    const has = batch.offers.filter((o) => c.offer_ids.includes(o.offer_id));
    const only = businesses.size === 1 ? nameOf(has[0]!.tenant_id) : undefined;
    return (
      <article key={c.code} className="paper" data-size={size}>
        <p className="paper-brand">
          <Logo className="paper-logo" />
          {agency ? batch.title : only}
        </p>
        <ul
          className="paper-offers"
          data-many={has.length > 3 ? "lots" : has.length > 1 ? "some" : undefined}
        >
          {has.map((o) => (
            <li key={o.offer_id}>
              <strong>{worth(o)}</strong>
              <span>
                {o.product_name
                  ? `${o.kind === "two_for_one" ? "en" : worth(o) === "Gratis" ? "1" : "en 1"} ${o.product_name}`
                  : "en tu cuenta"}
                {(!only || agency) && <em>{nameOf(o.tenant_id)}</em>}
              </span>
            </li>
          ))}
        </ul>
        <p className="paper-until">Hasta el {day.format(new Date(batch.ends_at))}</p>
        <div className="paper-how">
          <img src={c.qr} alt="" />
          <p className="paper-code">{cardText(c.code)}</p>
          <p>Escanéalo, guárdalo y muestra tu QR de Ruta Lojana al pagar.</p>
        </div>
      </article>
    );
  };
  if (pending.length === 0)
    return <Notice>Todos los papeles de esta tanda ya tienen dueño.</Notice>;
  const sheets = Math.ceil(pending.length / sizes[size].sheet);
  return (
    <div className="grid grid-cols-1 gap-4">
      <p>
        Cada papel tiene su propio código y vale una sola vez. Imprime en hojas A4, a tamaño real, y
        recorta por las líneas.
      </p>
      <Tabs
        label="Tamaño"
        value={size}
        onChange={setSize}
        tabs={(Object.keys(sizes) as Size[]).map((key) => ({ key, label: sizes[key].label }))}
      />
      {offers > sizes[size].offers && (
        <Notice tone="warn">
          Algunos llevan {offers} ofertas y no entran bien en este tamaño.{" "}
          {size === "card" ? "Usa el volante." : "Haz más papeles, con menos ofertas cada uno."}
        </Notice>
      )}
      <div className="paper-preview">{paper(pending[0]!)}</div>
      <Button safe className="min-h-14 justify-self-start text-lg" onClick={() => print()}>
        <Printer aria-hidden="true" className="size-5" /> Imprimir{" "}
        {pending.length === 1 ? "1 papel" : `${pending.length} papeles`} en{" "}
        {sheets === 1 ? "1 hoja" : `${sheets} hojas`}
      </Button>
      {/* Al imprimir solo sale esta copia, fuera de la ventana. */}
      {createPortal(
        <div className="print-only">
          <div className="papers" data-size={size}>
            {pending.map(paper)}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
