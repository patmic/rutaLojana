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
        "grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 border-y border-line py-3.5",
        className,
      )}
    >
      <span aria-hidden="true" className="pt-0.5 text-muted [&>svg]:size-8">
        {icon}
      </span>
      <div>
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[1.05rem] font-bold leading-tight">
          {title}
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[0.72rem] font-semibold leading-none text-amber-950">
            <Hammer aria-hidden="true" className="size-3" /> En desarrollo
          </span>
        </p>
        <div className="mt-1 text-[0.92rem] leading-snug text-muted">{children}</div>
      </div>
    </section>
  );
}
