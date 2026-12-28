import { Star } from "lucide-react";
import { cx } from "./controls";

const five = [1, 2, 3, 4, 5];
/** El mismo en todos los negocios, sobre fondos claros y oscuros. */
const gold = "fill-[#d97706] text-[#d97706]";

/** Calificación de los clientes. Sin votos, las estrellas van vacías y se dice. */
export function Stars({
  average,
  count,
  className,
}: {
  average?: number;
  count?: number;
  className?: string;
}) {
  const rated = !!count && average !== undefined;
  const number = average?.toLocaleString("es-EC", { minimumFractionDigits: 1 });
  return (
    <span className={cx("flex flex-wrap items-center gap-x-1.5 text-sm", className)}>
      <span className="sr-only">
        {rated
          ? `Calificación de los clientes: ${number} de 5, con ${count} ${count === 1 ? "voto" : "votos"}`
          : "Sin calificaciones"}
      </span>
      <span aria-hidden="true" className="relative flex shrink-0">
        {five.map((n) => (
          <Star key={n} className="size-3.5 text-muted opacity-60" />
        ))}
        {rated && (
          <span
            className="absolute inset-y-0 left-0 flex overflow-hidden"
            style={{ width: `${(average / 5) * 100}%` }}
          >
            {five.map((n) => (
              <Star key={n} className={cx("size-3.5 shrink-0", gold)} />
            ))}
          </span>
        )}
      </span>
      {rated ? (
        <span aria-hidden="true">
          <strong className="tabular-nums">{number}</strong>{" "}
          <span className="tabular-nums text-muted">({count})</span>
        </span>
      ) : (
        <span aria-hidden="true" className="text-muted">
          Sin votos
        </span>
      )}
    </span>
  );
}

/** Para calificar: un toque en la estrella guarda. */
export function StarInput({
  label,
  value = 0,
  disabled,
  onChange,
}: {
  label: string;
  value?: number;
  disabled?: boolean;
  onChange: (stars: number) => void;
}) {
  return (
    <div role="group" aria-label={`Califica ${label}`} className="-mx-1.5 flex">
      {five.map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          aria-pressed={value === n}
          aria-label={n === 1 ? "1 estrella" : `${n} estrellas`}
          onClick={() => onChange(n)}
          className="grid size-11 place-items-center rounded-full transition-transform duration-150 ease-ui active:scale-90"
        >
          <Star
            aria-hidden="true"
            className={cx("size-7", n <= value ? gold : "text-muted opacity-70")}
          />
        </button>
      ))}
    </div>
  );
}
