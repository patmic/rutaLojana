import { ApiClient, runtimeConfig } from "@localidad/api-sdk";
import { cx, Toaster, useAsync } from "@localidad/design-system";
import { SignInSheet, useSession, type Account } from "@localidad/site-kit";
import type { Telemetry } from "@localidad/telemetry-sdk";
import { ArrowLeft, Gift, MapPinned, ReceiptText, UserRound, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Accept } from "./Accept";
import { Atlas } from "./Atlas";
import { Me } from "./Me";
import { Privacy } from "./Privacy";
import { isFull, usePage, useParam, useSubview, type PanelPage } from "./route";

const tabs: { key: Exclude<PanelPage, "n">; label: string; icon: LucideIcon }[] = [
  { key: "mapa", label: "Rutas", icon: MapPinned },
  { key: "pedidos", label: "Pedidos", icon: ReceiptText },
  { key: "premios", label: "Premios", icon: Gift },
];

export function App({ account, telemetry }: { account: Account; telemetry: Telemetry }) {
  useSession(account);
  const page = usePage();
  const param = useParam();
  const view = useSubview();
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

  // La cuenta tapa el mapa sin desmontarlo: al volver, todo sigue como estaba.
  const full = isFull(page);
  const under = useRef<{ page: PanelPage; param: string; view: string }>({
    page: "mapa",
    param: "",
    view: "",
  });
  if (!isFull(page)) under.current = { page, param, view };
  const { current } = under;
  const back = `#/${[current.page, current.param, current.view].filter(Boolean).join("/")}`;

  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Con llaves: en Chrome reciente scrollTo devuelve una promesa, no una limpieza.
    void top.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [page]);

  return (
    <>
      <div inert={full}>
        <Atlas
          account={account}
          sites={sites}
          routes={routes}
          ratings={ratings.data}
          {...current}
        />
      </div>
      {full && (
        <div ref={top} className="fixed inset-0 z-40 overflow-y-auto bg-background">
          <div className="sticky top-0 z-10 border-b border-line bg-background pt-[env(safe-area-inset-top)]">
            <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-2">
              <a href={back} className="flex min-h-12 items-center gap-2 font-semibold">
                <ArrowLeft aria-hidden="true" className="size-5" /> Volver al mapa
              </a>
              <img src="/icono.svg" alt="Ruta Lojana" className="h-10 w-auto" />
            </div>
          </div>
          <main className="mx-auto max-w-2xl px-4 pb-16 pt-8">
            {page === "yo" && <Me account={account} />}
            {page === "privacidad" && <Privacy />}
            {page === "aceptar" && (
              <Accept key={param} account={account} token={param} sites={sites.data ?? []} />
            )}
          </main>
        </div>
      )}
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
        "flex items-center gap-2 whitespace-nowrap font-heading text-xl font-extrabold tracking-tight text-primary",
        className,
      )}
    >
      <img src="/icono.svg" alt="" className="h-11 w-auto" />
      Ruta Lojana
    </a>
  );
}

/** La cuenta va junto a la marca: no es una sección más. */
export function AccountLink({ name, className }: { name?: string; className?: string }) {
  return (
    <a
      href="#/yo"
      className={cx(
        "flex min-h-11 items-center gap-2 rounded-full px-3 text-base font-semibold",
        className,
      )}
    >
      <UserRound aria-hidden="true" className="size-5" />
      <span className="max-w-24 truncate">{name ?? "Yo"}</span>
    </a>
  );
}

export function Tabs({ current, className }: { current: PanelPage; className?: string }) {
  return (
    <nav aria-label="Principal" className={cx("flex", className)}>
      {tabs.map(({ key, label, icon: Icon }) => (
        <a
          key={key}
          href={`#/${key}`}
          aria-current={key === current ? "page" : undefined}
          className={cx(
            "grid min-h-16 flex-1 content-center justify-items-center gap-0.5 text-sm font-semibold transition-transform duration-150 ease-ui active:scale-95 lg:min-h-12 lg:flex lg:items-center lg:justify-center lg:gap-2 lg:rounded-xl lg:text-base",
            key === current
              ? "text-primary lg:bg-surface lg:text-ink"
              : "text-muted lg:hover:text-ink",
          )}
        >
          <span
            className={cx(
              "rounded-full px-4 py-1 lg:p-0",
              key === current && "bg-primary/12 lg:bg-transparent",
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
