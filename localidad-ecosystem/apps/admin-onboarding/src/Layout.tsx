import { cx, Sheet, LeaveGuard } from "@localidad/design-system";
import { Logo } from "@localidad/design-system/logo";
import { profileName, type AdminContext } from "@localidad/site-kit/admin";
import { LogOut, Menu, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

export interface NavItem {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** Cuántas cosas esperan atención. */
  count?: number;
  /** Separa la barra lateral en grupos. */
  group: string;
  /** Se queda en la barra de abajo del celular. */
  pin?: boolean;
  external?: boolean;
}

/** Barra lateral en computadora; en celular, cuatro accesos y "Más". */
export function Layout({
  ctx,
  title,
  top,
  nav,
  current,
  children,
}: {
  ctx: AdminContext;
  title: string;
  /** Enlaces junto al título: volver, ver el sitio. */
  top?: ReactNode;
  nav: NavItem[];
  current: string;
  children: ReactNode;
}) {
  const [more, setMore] = useState(false);
  // Con más de cinco secciones, abajo van las fijadas y se completa con las que siguen.
  const chosen = [...nav.filter((i) => i.pin), ...nav.filter((i) => !i.pin)].slice(0, 4);
  const main = nav.length > 5 ? nav.filter((i) => chosen.includes(i)) : nav;
  const rest = nav.length > 5 ? nav.filter((i) => !chosen.includes(i)) : [];
  const waiting = rest.reduce((n, i) => n + (i.count ?? 0), 0);
  const groups = [...new Set(nav.map((i) => i.group))];

  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-1 overflow-y-auto border-r border-line bg-surface px-3 py-5 lg:flex">
        <div className="mb-3 grid gap-2 px-3">
          <Logo className="h-16 w-auto" />
          <p className="font-heading text-xl font-bold leading-tight">{title}</p>
          {top}
        </div>
        <nav aria-label="Secciones" className="grid gap-4">
          {groups.map((g) => (
            <div key={g} className="grid gap-0.5">
              {g && <p className="px-3 pb-1 text-sm text-muted">{g}</p>}
              {nav
                .filter((i) => i.group === g)
                .map((i) => (
                  <SideLink key={i.key} item={i} active={i.key === current} />
                ))}
            </div>
          ))}
        </nav>
        <div className="mt-auto grid gap-1 pt-4">
          <p className="truncate px-3 text-sm text-muted" title={ctx.user.email}>
            <strong className="block text-ink">{profileName(ctx.user)}</strong>
            {ctx.user.name || ctx.user.email}
          </p>
          <SignOut ctx={ctx} />
        </div>
      </aside>

      <div className="min-w-0">
        <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5 lg:hidden">
          <Logo className="h-10 w-auto shrink-0" />
          <p className="min-w-0 flex-1 truncate font-heading text-lg font-bold leading-tight">
            {title}
            <span className="block font-sans text-sm font-normal text-muted">
              {profileName(ctx.user)}
            </span>
          </p>
          {top}
        </header>
        <main className="mx-auto max-w-6xl p-4 pb-28 lg:px-8 lg:py-8">{children}</main>
        <LeaveGuard />
      </div>

      <nav
        aria-label="Secciones"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {main.map((i) => (
          <a
            key={i.key}
            href={i.href}
            aria-current={i.key === current ? "page" : undefined}
            className={barItem(i.key === current)}
          >
            <Icon item={i} active={i.key === current} />
            {i.label}
          </a>
        ))}
        {rest.length > 0 && (
          <button
            type="button"
            onClick={() => setMore(true)}
            className={barItem(rest.some((i) => i.key === current))}
          >
            <Icon
              item={{ icon: Menu, count: waiting }}
              active={rest.some((i) => i.key === current)}
            />
            Más
          </button>
        )}
      </nav>
      <Sheet open={more} title={title} onClose={() => setMore(false)}>
        <nav aria-label="Más secciones" className="grid gap-1" onClick={() => setMore(false)}>
          {rest.map((i) => (
            <SideLink key={i.key} item={i} active={i.key === current} />
          ))}
          <hr className="my-2 border-line" />
          <SignOut ctx={ctx} />
        </nav>
      </Sheet>
    </div>
  );
}

const barItem = (active: boolean) =>
  cx(
    "grid min-h-16 flex-1 content-center justify-items-center gap-0.5 text-xs font-semibold transition-transform duration-150 ease-ui active:scale-95",
    active ? "text-primary" : "text-muted",
  );

function Icon({ item, active }: { item: Pick<NavItem, "icon" | "count">; active: boolean }) {
  return (
    <span className={cx("relative rounded-full px-4 py-1", active && "bg-primary/12")}>
      <item.icon aria-hidden="true" className="size-6" />
      {!!item.count && (
        <span className="absolute -top-1 right-1 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-bold text-white">
          {item.count}
          <span className="sr-only"> por atender</span>
        </span>
      )}
    </span>
  );
}

function SideLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex min-h-11 items-center gap-3 rounded-control px-3 font-semibold transition-colors duration-150",
        active ? "bg-primary text-on-primary" : "hover:bg-ink/5",
      )}
    >
      <item.icon aria-hidden="true" className="size-5 shrink-0" />
      <span className="flex-1">{item.label}</span>
      {!!item.count && (
        <span
          className={cx(
            "grid min-w-6 place-items-center rounded-full px-1.5 text-sm font-bold tabular-nums",
            active ? "bg-on-primary text-primary" : "bg-accent text-white",
          )}
        >
          {item.count}
        </span>
      )}
    </a>
  );
}

function SignOut({ ctx }: { ctx: AdminContext }) {
  return (
    <button
      type="button"
      onClick={ctx.signOut}
      className="flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left font-semibold hover:bg-ink/5"
    >
      <LogOut aria-hidden="true" className="size-5" /> Salir
    </button>
  );
}
