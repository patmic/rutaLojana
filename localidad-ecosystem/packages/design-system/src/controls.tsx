import {
  createContext,
  useContext,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");

const variants = {
  primary: "bg-primary text-on-primary hover:brightness-110",
  secondary: "border border-line bg-surface text-ink hover:border-muted",
  ghost: "text-ink hover:bg-ink/5",
  danger: "bg-red-700 text-white hover:bg-red-800",
};

const ReadOnlyContext = createContext(false);

/** Dentro, los campos se ven pero no se editan y los botones de acción no aparecen. */
export const ReadOnly = ReadOnlyContext.Provider;
export const useReadOnly = () => useContext(ReadOnlyContext);

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** No cambia datos: se muestra también en modo de solo lectura. */
  safe?: boolean;
  variant?: keyof typeof variants;
  size?: "md" | "sm";
  busy?: boolean;
}

/** 56 px de alto en tamaño normal para los clientes: cómodo para cualquier pulgar. */
export function buttonClass(
  variant: keyof typeof variants = "primary",
  size: "md" | "sm" = "md",
  className?: string,
) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-control text-center font-semibold leading-tight transition-[transform,background-color,border-color,filter,opacity] duration-150 ease-ui active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
    size === "md" ? "min-h-(--rl-control) px-5 text-base" : "min-h-11 px-4 text-sm",
    variants[variant],
    className,
  );
}

export function Button({
  safe,
  variant,
  size,
  busy,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  if (useReadOnly() && !safe) return null;
  return (
    <button
      type={type}
      className={buttonClass(variant, size, className)}
      disabled={disabled || busy}
      aria-busy={busy}
      {...rest}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
    />
  );
}

// text-base (16 px) evita que iOS haga zoom al enfocar un campo.
const control =
  "w-full min-h-(--rl-control) rounded-control border border-line bg-surface px-3 py-2 text-base text-ink placeholder:text-muted disabled:opacity-60";

export function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: (id: string, hintId?: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={cx("grid min-w-0 content-start gap-1", className)}>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children(id, hint ? `${id}-hint` : undefined)}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

type Labeled = { label: string; hint?: string; fieldClass?: string };

export function TextField({
  label,
  hint,
  fieldClass,
  className,
  ...rest
}: Labeled & InputHTMLAttributes<HTMLInputElement>) {
  const readOnly = useReadOnly();
  return (
    <Field label={label} hint={hint} className={fieldClass}>
      {(id, hintId) => (
        <input
          id={id}
          aria-describedby={hintId}
          className={cx(control, className)}
          {...rest}
          disabled={(readOnly && rest.type !== "search") || rest.disabled}
        />
      )}
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  fieldClass,
  className,
  ...rest
}: Labeled & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const readOnly = useReadOnly();
  return (
    <Field label={label} hint={hint} className={fieldClass}>
      {(id, hintId) => (
        <textarea
          id={id}
          aria-describedby={hintId}
          rows={3}
          className={cx(control, className)}
          {...rest}
          disabled={readOnly || rest.disabled}
        />
      )}
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  fieldClass,
  className,
  children,
  ...rest
}: Labeled & SelectHTMLAttributes<HTMLSelectElement>) {
  const readOnly = useReadOnly();
  return (
    <Field label={label} hint={hint} className={fieldClass}>
      {(id, hintId) => (
        <select
          id={id}
          aria-describedby={hintId}
          className={cx(control, className)}
          {...rest}
          disabled={readOnly || rest.disabled}
        >
          {children}
        </select>
      )}
    </Field>
  );
}

export function Switch({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const readOnly = useReadOnly();
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      <span className="font-medium">{label}</span>
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={checked}
        disabled={readOnly || disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden="true"
        className="relative h-7 w-12 shrink-0 rounded-full bg-muted/50 transition-colors duration-200 after:absolute after:left-1 after:top-1 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-disabled:opacity-50"
      />
    </label>
  );
}

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const button =
    "grid size-12 place-items-center rounded-full border border-line bg-surface text-xl font-semibold transition-transform duration-150 ease-ui active:scale-95 disabled:opacity-40";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-2">
      <button
        type="button"
        className={button}
        aria-label="Quitar uno"
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <output className="min-w-8 text-center text-lg font-semibold tabular-nums">{value}</output>
      <button
        type="button"
        className={button}
        aria-label="Agregar uno"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

/** Opciones grandes para escoger una: se ve cuál está marcada sin depender del color. */
export function ChoiceGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  columns = 2,
}: {
  label: string;
  options: { key: T; label: string; hint?: string; icon?: ReactNode; disabled?: boolean }[];
  value: T | undefined;
  onChange: (v: T) => void;
  columns?: 1 | 2 | 3;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx("grid gap-3", { 1: "", 2: "grid-cols-2", 3: "grid-cols-3" }[columns])}
    >
      {options.map((o) => (
        <label
          key={o.key}
          className="relative flex min-h-16 cursor-pointer items-center gap-3 rounded-card border border-line bg-surface p-4 transition-[transform,border-color,background-color] duration-150 ease-ui active:scale-[0.98] has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:outline-3"
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={o.key === value}
            disabled={o.disabled}
            onChange={() => onChange(o.key)}
          />
          {o.icon}
          <span className="min-w-0">
            <span className="block font-semibold leading-tight">{o.label}</span>
            {o.hint && <span className="block text-sm opacity-80">{o.hint}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}
