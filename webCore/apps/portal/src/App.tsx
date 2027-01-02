import { ApiClient, runtimeConfig } from "@localidad/api-sdk";
import { cx, Toaster, useAsync } from "@localidad/design-system";
import { isLite, SignInSheet, useSession, type Account } from "@localidad/site-kit";
import type { Telemetry } from "@localidad/telemetry-sdk";
import {
  ArrowLeft,
  CalendarDays,
  Gift,
  MapPinned,
  QrCode,
  ReceiptText,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Accept } from "./Accept";
import { Atlas } from "./Atlas";
import { Door, inside as social } from "./Door";
import { Me } from "./Me";
import { PaperCoupon } from "./PaperCoupon";
import { PassGuide, PassSheet } from "./Pass";
import { Privacy } from "./Privacy";
import { thrifty } from "./ahead";
import { isFull, usePage, useParam, useSubview, type PanelPage } from "./route";
import { warmFiles } from "./warm";

const tabs: { key: Exclude<PanelPage, "n">; label: string; icon: LucideIcon }[] = [
  { key: "mapa", label: "Rutas", icon: MapPinned },
  { key: "pedidos", label: "Pedidos", icon: ReceiptText },
  { key: "reservas", label: "Reservas", icon: CalendarDays },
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

  // La versión ligera no deja negocios abiertos de antemano: al menos sus archivos ya están.
  const some = sites.data?.[0];
  useEffect(() => {
    if (!some || !isLite() || thrifty()) return;
    const timer = setTimeout(() => void warmFiles(some), 2500);
    return () => clearTimeout(timer);
  }, [some]);

  // La cuenta tapa el mapa sin desmontarlo: al volver, todo sigue como estaba.
  const full = isFull(page);
  const under = useRef<{ page: PanelPage; param: string; view: string }>({
    page: "mapa",
    param: "",
    view: "",
  });
  const passOpen = page === "qr";
  if (!isFull(page) && page !== "qr") under.current = { page, param, view };
  const { current } = under;
  const back = `#/${[current.page, current.param, current.view].filter(Boolean).join("/")}`;

  // Cerrar el QR deja la pantalla de antes. Si la app se abrió en él, va al mapa.
  const inside = useRef(false);
  useEffect(() => {
    if (!passOpen) inside.current = true;
  }, [passOpen]);
  const closePass = () => (inside.current ? history.back() : location.replace(back));
  // La página de un negocio también lo pide, desde su esquina.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin === location.origin && (e.data as { type?: string } | null)?.type === "rl:qr")
        location.hash = "#/qr";
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);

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
            {page === "cupon" && (
              <PaperCoupon
                key={param}
                account={account}
                api={api}
                code={param}
                sites={sites.data}
              />
            )}
            {page === "aceptar" && (
              <Accept key={param} account={account} token={param} sites={sites.data ?? []} />
            )}
          </main>
        </div>
      )}
      <PassSheet account={account} sites={sites.data ?? []} open={passOpen} onClose={closePass} />
      {/* Quien llega desde una red social ya ve una ventana: la guía espera a otra visita. */}
      <PassGuide ready={page === "mapa" && !!sites.data && !social} />
      <Door ready={(page === "mapa" || page === "n") && !!sites.data} />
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
        "flex items-center gap-2 whitespace-nowrap font-heading text-[1.45rem] leading-none text-ink",
        className,
      )}
    >
      <img src="/icono.svg" alt="" className="h-10 w-auto" />
      Ruta Lojana
    </a>
  );
}

/** La cuenta, con el QR, va junto a la marca: no es una sección más. */
export function AccountLink({ name, className }: { name?: string; className?: string }) {
  return (
    <a
      href="#/qr"
      data-pass-door
      aria-label={name ? `Tu QR y tu cuenta, ${name}` : "Tu QR y tu cuenta"}
      className={cx(
        "flex min-h-11 items-center gap-2 rounded-full px-3 text-base font-semibold",
        className,
      )}
    >
      <QrCode aria-hidden="true" className="size-5" />
      <span className="max-w-24 truncate">{name ?? "Mi QR"}</span>
    </a>
  );
}

export function Tabs({
  current,
  routes,
  drafts,
  className,
}: {
  current: PanelPage;
  /** En el celular las rutas ya se abren desde la hoja del mapa. */
  routes: boolean;
  /** Hay un pedido sin enviar. */
  drafts: boolean;
  className?: string;
}) {
  return (
    <nav aria-label="Principal" className={cx("flex", className)}>
      {tabs.map(
        ({ key, label, icon: Icon }) =>
          (routes || key !== "mapa") && (
            <a
              key={key}
              href={`#/${key}`}
              aria-current={key === current ? "page" : undefined}
              className={cx(
                "press grid min-h-(--tabs) flex-1 content-center justify-items-center gap-0.5 text-[0.75rem] font-semibold relative lg:min-h-14 lg:rounded-xl lg:text-[0.85rem]",
                key === current
                  ? "text-primary lg:bg-surface lg:text-ink"
                  : "text-muted lg:hover:text-ink",
              )}
            >
              <Icon
                aria-hidden="true"
                strokeWidth={key === current ? 2.4 : 2}
                className={cx(
                  "size-6 transition-transform duration-300 ease-ui lg:size-5",
                  key === current && "-translate-y-0.5 lg:translate-y-0",
                )}
              />
              {key === "pedidos" && drafts && (
                <span className="absolute left-[calc(50%+0.6rem)] top-1.5 size-2.5 rounded-full bg-[#d23d1f]">
                  <span className="sr-only">Tienes un pedido sin enviar</span>
                </span>
              )}
              {label}
            </a>
          ),
      )}
    </nav>
  );
}
