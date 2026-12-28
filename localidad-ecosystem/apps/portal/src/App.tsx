import { ApiClient, runtimeConfig } from "@localidad/api-sdk";
import { cx, Toaster, useAsync } from "@localidad/design-system";
import { SignInSheet, useSession, type Account } from "@localidad/site-kit";
import type { Telemetry } from "@localidad/telemetry-sdk";
import { Gift, MapPinned, ReceiptText, UserRound, type LucideIcon } from "lucide-react";
import { useEffect, useMemo } from "react";
import { Accept } from "./Accept";
import { Activity } from "./Activity";
import { Explore } from "./Explore";
import { Me } from "./Me";
import { Privacy } from "./Privacy";
import { Rewards } from "./Rewards";
import { usePage, useParam, type Page } from "./route";

const tabs: { key: Page; label: string; icon: LucideIcon }[] = [
  { key: "mapa", label: "Rutas", icon: MapPinned },
  { key: "pedidos", label: "Pedidos", icon: ReceiptText },
  { key: "premios", label: "Premios", icon: Gift },
  { key: "yo", label: "Yo", icon: UserRound },
];

export function App({ account, telemetry }: { account: Account; telemetry: Telemetry }) {
  useSession(account);
  const page = usePage();
  const param = useParam();
  const api = useMemo(
    () =>
      new ApiClient({
        baseUrl: runtimeConfig().apiUrl,
        onRequest: (r) => telemetry.request("portal", r),
      }),
    [telemetry],
  );
  const sites = useAsync(() => api.get("/api/public/sites"), [api]);
  // Sin rutas el mapa funciona igual, con todos los negocios a la vez.
  const routes = useAsync(() => api.get("/api/public/routes"), [api]);
  // Sin calificaciones las fichas salen igual, sin estrellas.
  const ratings = useAsync(() => api.get("/api/public/ratings"), [api]);
  useEffect(() => {
    // Con llaves: en Chrome reciente scrollTo devuelve una promesa, no una limpieza.
    void scrollTo({ top: 0 });
  }, [page]);

  const nav = <Tabs current={page} />;
  return (
    <>
      {/* El mapa queda montado: al volver sigue donde estaba. */}
      <div hidden={page !== "mapa"}>
        <Explore
          sites={sites}
          routes={routes}
          ratings={ratings.data}
          nav={nav}
          visible={page === "mapa"}
        />
      </div>
      {page !== "mapa" && (
        <div className="mx-auto max-w-2xl px-4 pb-32 pt-[max(1.5rem,env(safe-area-inset-top))] lg:pt-28">
          <div className="hidden lg:fixed lg:inset-x-0 lg:top-0 lg:z-20 lg:block lg:border-b lg:border-line lg:bg-background">
            <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
              <Brand />
              {nav}
            </div>
          </div>
          <main>
            {page === "pedidos" && <Activity account={account} sites={sites.data ?? []} />}
            {page === "premios" && <Rewards account={account} sites={sites.data ?? []} />}
            {page === "yo" && <Me account={account} />}
            {page === "privacidad" && <Privacy />}
            {page === "aceptar" && (
              <Accept key={param} account={account} token={param} sites={sites.data ?? []} />
            )}
          </main>
        </div>
      )}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        {nav}
      </div>
      <SignInSheet session={account} />
      <Toaster />
    </>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <a
      href="#/mapa"
      className={cx(
        "flex items-center gap-2.5 font-heading text-xl font-extrabold tracking-tight text-primary",
        className,
      )}
    >
      <img src="/icono.svg" alt="" className="h-11 w-auto" />
      Ruta Lojana
    </a>
  );
}

function Tabs({ current }: { current: Page }) {
  const active = current === "privacidad" || current === "aceptar" ? "yo" : current;
  return (
    <nav aria-label="Principal" className="flex lg:gap-1">
      {tabs.map(({ key, label, icon: Icon }) => (
        <a
          key={key}
          href={`#/${key}`}
          aria-current={key === active ? "page" : undefined}
          className={cx(
            "grid min-h-16 flex-1 content-center justify-items-center gap-0.5 text-sm font-semibold transition-transform duration-150 ease-ui active:scale-95 lg:min-h-11 lg:grid-flow-col lg:items-center lg:gap-2 lg:rounded-full lg:px-3.5",
            key === active
              ? "text-primary lg:bg-primary lg:text-on-primary"
              : "text-muted lg:hover:bg-ink/5",
          )}
        >
          <span
            className={cx(
              "rounded-full px-4 py-1 transition-colors duration-200 lg:p-0",
              key === active && "bg-primary/12 lg:bg-transparent",
            )}
          >
            <Icon aria-hidden="true" className="size-6 lg:size-5" />
          </span>
          {label}
        </a>
      ))}
    </nav>
  );
}
