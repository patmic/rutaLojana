import type { AdminContext } from "@localidad/site-kit/admin";
import { LogOut } from "lucide-react";

export function Header({ ctx }: { ctx: AdminContext }) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2">
        <a href="#/" className="mr-auto font-heading text-xl font-bold text-primary">
          Ruta Lojana
        </a>
        <span className="hidden truncate text-muted sm:block">{ctx.user.email}</span>
        <button
          type="button"
          onClick={ctx.signOut}
          className="inline-flex min-h-11 items-center gap-2 rounded-control px-3 font-semibold hover:bg-ink/5"
        >
          <LogOut aria-hidden="true" className="size-4" /> Salir
        </button>
      </div>
    </header>
  );
}
