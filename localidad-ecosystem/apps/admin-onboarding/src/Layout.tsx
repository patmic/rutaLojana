import { Confirm, cx, LeaveGuard, Sheet } from "@localidad/design-system";
import { Logo } from "@localidad/design-system/logo";
import {
  hasUnsent,
  jobNames,
  jobsOf,
  profileName,
  type AdminContext,
} from "@localidad/site-kit/admin";
import { ChevronRight, LogOut, Menu, Star, type LucideIcon } from "lucide-react";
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
  place,
  account,
  nav,
  current,
  children,
}: {
  ctx: AdminContext;
  title: string;
  /** Enlaces junto al título: volver, ver el sitio. */
  top?: ReactNode;
  /** En qué local se trabaja, si hay varios. */
  place?: ReactNode;
  /** Dirección de Mi cuenta. */
  account?: string;
  nav: NavItem[];
  current: string;
  children: ReactNode;
}) {
  const [more, setMore] = useState(false);
  const [me, setMe] = useState(false);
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
        {/* Queda fija: el local donde se trabaja se ve siempre, y la sesión está a un toque. */}
        <header className="sticky top-0 z-20 flex h-(--rl-top) items-center gap-2.5 border-b border-line bg-surface px-3 lg:hidden">
          {place ? (
            <div className="min-w-0 flex-1">{place}</div>
          ) : (
            <>
              <Logo className="h-10 w-auto shrink-0" />
              <p className="min-w-0 flex-1 truncate font-heading text-lg font-bold leading-tight">
                {title}
              </p>
            </>
          )}
          <button
            type="button"
            onClick={() => setMe(true)}
            aria-label={`Tu sesión: ${ctx.user.name || ctx.user.email}, ${profileName(ctx.user)}`}
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-line py-1 pl-3 pr-1 font-semibold transition-transform duration-150 ease-ui active:scale-95"
          >
            {profileName(ctx.user)}
            <Face user={ctx.user} />
          </button>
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
      <Sheet autosave open={me} title="Tu sesión" onClose={() => setMe(false)}>
        <div className="grid gap-4">
          <Who user={ctx.user} business={title} />
          {place && <div className="flex">{place}</div>}
          <nav aria-label="Tu sesión" className="grid gap-1" onClick={() => setMe(false)}>
            {account && (
              <a
                href={account}
                className="flex min-h-12 items-center justify-between gap-3 rounded-control px-3 font-semibold hover:bg-ink/5"
              >
                Mi cuenta y contraseña
                <ChevronRight aria-hidden="true" className="size-5 text-muted" />
              </a>
            )}
            {top && <div className="px-3">{top}</div>}
          </nav>
          <SignOut ctx={ctx} big />
        </div>
      </Sheet>
      <Sheet open={more} title={title} onClose={() => setMore(false)}>
        <nav aria-label="Más secciones" className="grid gap-1" onClick={() => setMore(false)}>
          {rest.map((i) => (
            <SideLink key={i.key} item={i} active={i.key === current} />
          ))}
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

export function SignOut({ ctx, big }: { ctx: AdminContext; big?: boolean }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => (hasUnsent() ? setAsking(true) : ctx.signOut())}
        className={cx(
          "flex w-full items-center gap-3 rounded-control font-semibold",
          big
            ? "min-h-14 justify-center border-2 border-red-700 text-lg text-red-700 active:bg-red-50"
            : "min-h-11 px-3 text-left hover:bg-ink/5",
        )}
      >
        <LogOut aria-hidden="true" className="size-5" /> Cerrar sesión
      </button>
      <Confirm
        open={asking}
        title="Tienes algo sin enviar"
        no="Seguir aquí"
        yes="Cerrar sesión y borrarlo"
        onNo={() => setAsking(false)}
        onYes={ctx.signOut}
      >
        Hay un pedido a medio tomar, o un cambio que espera el internet.
      </Confirm>
    </>
  );
}

/** Sus iniciales, para reconocer de quién es la sesión sin leer. */
function Face({ user }: { user: AdminContext["user"] }) {
  const words = (user.name || user.email).trim().split(/\s+/);
  return (
    <span
      aria-hidden="true"
      className="grid size-9 place-items-center rounded-full bg-primary text-sm font-bold uppercase text-on-primary"
    >
      {words[0]![0]}
      {words.length > 1 && words.at(-1)![0]}
    </span>
  );
}

/** Quién es y qué hace: el puesto principal resaltado, los demás al lado. */
export function Who({ user, business }: { user: AdminContext["user"]; business: string }) {
  const [main, ...others] = jobsOf(user);
  return (
    <div className="grid gap-2">
      <p className="leading-snug">
        <strong className="block text-xl">{user.name || user.email}</strong>
        <span className="text-muted">{business}</span>
      </p>
      <p className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 font-bold text-on-primary">
          {others.length > 0 && <Star aria-hidden="true" className="size-4 fill-current" />}
          {main ? jobNames[main] : profileName(user)}
        </span>
        {others.map((j) => (
          <span key={j} className="rounded-full border border-line px-3 py-1.5 font-semibold">
            {jobNames[j]}
          </span>
        ))}
      </p>
      {others.length > 0 && (
        <p className="text-sm text-muted">Con la estrella, tu puesto principal.</p>
      )}
    </div>
  );
}
