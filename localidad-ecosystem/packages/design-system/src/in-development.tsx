import { Hammer } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./controls";

/** El lugar de algo que todavía no funciona. Lo dice claro y no lo simula. */
export function InDevelopment({
  title,
  icon,
  className,
  children,
}: {
  title: string;
  icon: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={cx(
        "grid gap-3 rounded-card border-2 border-dashed border-muted/50 p-5",
        className,
      )}
    >
      <span className="inline-flex items-center gap-2 justify-self-start rounded-full bg-amber-100 px-3 py-1.5 text-sm font-semibold leading-none text-amber-950">
        <Hammer aria-hidden="true" className="size-4" /> En desarrollo
      </span>
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="shrink-0 text-muted [&>svg]:size-12">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="font-heading text-xl font-bold leading-tight">{title}</p>
          <div className="mt-1 text-muted">{children}</div>
        </div>
      </div>
    </section>
  );
}
