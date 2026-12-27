import type { MenuCategory } from "@localidad/api-sdk";
import { cx } from "@localidad/design-system";
import { useEffect, useRef, useState } from "react";

export const categoryId = (c: Pick<MenuCategory, "category_id">) => `cat-${c.category_id}`;

/** Fila de categorías que acompaña al bajar y marca en cuál vas. */
export function CategoryNav({ categories }: { categories: MenuCategory[] }) {
  const ids = categories.map(categoryId).join();
  const [active, setActive] = useState(ids.split(",")[0]);
  const row = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const current = entries.find((e) => e.isIntersecting);
        if (current) setActive(current.target.id);
      },
      { rootMargin: "-25% 0px -70% 0px" },
    );
    for (const id of ids.split(",")) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [ids]);

  // Mueve solo la fila; scrollIntoView movería también la página.
  useEffect(() => {
    const chip = row.current?.querySelector<HTMLElement>("[aria-current]");
    if (!chip || !row.current) return;
    row.current.scrollTo({
      left: chip.offsetLeft - (row.current.clientWidth - chip.offsetWidth) / 2,
      behavior: "smooth",
    });
  }, [active]);

  return (
    <nav
      aria-label="Categorías de la carta"
      className="sticky top-(--shell-header,0rem) z-20 -mx-4 bg-background"
    >
      <div
        ref={row}
        className="relative flex gap-2 overflow-x-auto px-4 py-2.5 [scrollbar-width:none]"
      >
        {categories.map((c) => {
          const id = categoryId(c);
          return (
            <button
              key={id}
              type="button"
              aria-current={id === active || undefined}
              onClick={() => document.getElementById(id)?.scrollIntoView({ block: "start" })}
              className={cx(
                "min-h-12 shrink-0 rounded-full px-5 font-semibold transition-[transform,background-color,color] duration-150 ease-ui active:scale-[0.97]",
                id === active
                  ? "bg-primary text-on-primary"
                  : "border border-line bg-surface text-ink",
              )}
            >
              {c.name}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
