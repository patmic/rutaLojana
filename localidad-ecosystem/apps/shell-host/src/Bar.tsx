import { cx, Words } from "@localidad/design-system";
import type { SiteSession } from "@localidad/site-kit";
import { ArrowLeft, QrCode } from "lucide-react";
import { useEffect, useState } from "react";
import { embedded, goBack } from "./embed";

/**
 * Barra de arriba en el celular y en el panel. Sobre la portada solo flotan los
 * botones, porque el nombre ya llena la pantalla; al bajar, el nombre sube a la
 * barra con la letra del negocio y se queda.
 */
export function Bar({
  session,
  overHero,
  back,
  room,
}: {
  session: SiteSession;
  overHero: boolean;
  back: boolean;
  room: number;
}) {
  const { site } = session;
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    const title = overHero && document.querySelector("h1");
    if (!title) return;
    const observer = new IntersectionObserver(([e]) => setPassed(!e!.isIntersecting), {
      rootMargin: "-56px 0px 0px 0px",
    });
    observer.observe(title);
    return () => observer.disconnect();
  }, [overHero]);
  const solid = !overHero || passed;
  const name = site.short_name || site.display_name;
  const button = cx(
    "press grid size-11 shrink-0 place-items-center rounded-full transition-[scale,background-color,color] duration-300",
    solid ? "text-ink" : "bg-black/40 text-white",
  );
  return (
    <header
      className="pointer-events-none fixed inset-x-0 top-0 z-30 flex h-(--shell-header) items-center gap-2 px-2"
      style={{ paddingRight: room ? `${room}px` : undefined }}
    >
      <span
        aria-hidden="true"
        className={cx(
          "absolute inset-0 -z-10 origin-top border-b border-line bg-background transition-transform duration-400 ease-[var(--rl-ease-drawer)] motion-reduce:transition-none",
          !solid && "-translate-y-full",
        )}
      />
      {back && (
        <button
          type="button"
          onClick={goBack}
          aria-label="Volver"
          className={cx(button, "pointer-events-auto")}
        >
          <ArrowLeft aria-hidden="true" className="size-5.5" />
        </button>
      )}
      <a
        href="#carta"
        title={site.display_name}
        aria-hidden={!solid || undefined}
        tabIndex={solid ? undefined : -1}
        onClick={() => scrollTo({ top: 0 })}
        className={cx(
          "min-w-0 flex-1 overflow-hidden py-1",
          !back && "pl-2",
          solid && "pointer-events-auto",
        )}
      >
        <span
          className={cx(
            "line-clamp-2 font-heading leading-[1.05] transition-[translate,opacity] duration-500 ease-ui motion-reduce:transition-none",
            name.length > 24 ? "text-[1.05rem]" : "text-[1.3rem]",
            !solid && "translate-y-[130%] opacity-0",
          )}
        >
          {name}
        </span>
      </a>
      {session.has("loyalty") && !room && (
        <button
          type="button"
          aria-label="Mostrar mi QR"
          onClick={() => showCode(session)}
          className={cx(button, "pointer-events-auto")}
        >
          <QrCode aria-hidden="true" className="size-5.5" />
        </button>
      )}
    </header>
  );
}

export function showCode(session: SiteSession) {
  // En la app el QR es uno solo para toda la ruta, y se abre encima de lo que se ve.
  if (embedded) return window.parent.postMessage({ type: "rl:qr" }, "*");
  const app = session.appUrl("premios");
  if (app) return location.assign(app);
  session.showCode();
  location.hash = "premios";
}

/** Título de una sección, en la letra del negocio. */
export function Title({ children, className }: { children: string; className?: string }) {
  return (
    <h2 className={cx("text-balance text-[clamp(2rem,9.5vw,3.25rem)] leading-[0.98]", className)}>
      <Words>{children}</Words>
    </h2>
  );
}
