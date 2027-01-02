import { siteUrl, type Order, type Reservation, type TenantDetail } from "@localidad/api-sdk";
import {
  Badge,
  Button,
  LoadError,
  Notice,
  ReadOnly,
  Skeleton,
  toast,
  useAsync,
} from "@localidad/design-system";
import { does, jobsOf, type AdminContext } from "@localidad/site-kit/admin";
import { placeKey } from "@localidad/site-kit";
import {
  Armchair,
  ArrowLeft,
  Banknote,
  CalendarDays,
  ChefHat,
  ExternalLink,
  Gift,
  History,
  House,
  Palette,
  ReceiptText,
  Settings2,
  Store,
  Tag,
  UserRound,
  UsersRound,
  UtensilsCrossed,
  Volume2,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { Layout } from "./Layout";
import { useOrders, useReservations, type Watcher } from "./live";
import { PlaceCapsule, PlaceSheet, usePlaceFilter } from "./places";
import { businessHref } from "./route";
import { AccountSection } from "./sections/Account";
import { Appearance } from "./sections/Appearance";
import { Cash } from "./sections/Cash";
import { Customers } from "./sections/Customers";
import { Floor } from "./sections/Floor";
import { Home } from "./sections/Home";
import { Kitchen } from "./sections/Kitchen";
import { Logbook } from "./sections/Logbook";
import { Loyalty } from "./sections/Loyalty";
import { Menu } from "./sections/Menu";
import { Orders } from "./sections/Orders";
import { Places } from "./sections/Places";
import { Platform } from "./sections/Platform";
import { Promos } from "./sections/Promos";
import { Reservations } from "./sections/Reservations";
import { Staff } from "./sections/Staff";
import { isoDay, tenantStatus, type SectionProps } from "./shared";
import { unlockSound, useSoundReady } from "./sound";

export interface LiveProps extends SectionProps {
  orders: ReturnType<typeof useOrders>;
  reservations: ReturnType<typeof useReservations>;
}

type Who = Watcher | "superadmin";
interface Section {
  key: string;
  label: string;
  icon: LucideIcon;
  group: string;
  module?: string;
  who: Who[];
  /** Va en la barra de abajo del celular: es lo que se usa todo el día. */
  pin?: boolean;
  View: ComponentType<LiveProps>;
}

const business = "Personalizar";
const day = "El día a día";
// El orden es el del menú: la gerencia ve primero lo que personaliza.
const sections: Section[] = [
  {
    key: "inicio",
    label: "Inicio",
    icon: House,
    group: "",
    who: ["manager"],
    pin: true,
    View: Home,
  },
  {
    key: "carta",
    label: "Menú",
    icon: UtensilsCrossed,
    group: business,
    module: "catalog",
    who: ["manager"],
    View: Menu,
  },
  {
    key: "promociones",
    label: "Promociones",
    icon: Tag,
    group: business,
    module: "promos",
    who: ["manager"],
    View: Promos,
  },
  {
    key: "apariencia",
    label: "Apariencia",
    icon: Palette,
    group: business,
    who: ["manager"],
    View: Appearance,
  },
  {
    key: "local",
    label: "Locales y horarios",
    icon: Store,
    group: business,
    who: ["manager"],
    View: Places,
  },
  {
    key: "equipo",
    label: "Equipo",
    icon: UserRound,
    group: business,
    who: ["manager"],
    View: Staff,
  },
  {
    key: "clientes",
    label: "Clientes",
    icon: UsersRound,
    group: business,
    who: ["manager"],
    View: Customers,
  },
  {
    key: "salon",
    label: "Salón",
    icon: Armchair,
    group: day,
    module: "reservations",
    who: ["manager", "salon", "despacho", "recepcion"],
    pin: true,
    View: Floor,
  },
  {
    key: "pedidos",
    label: "Pedidos",
    icon: ReceiptText,
    group: day,
    module: "orders",
    who: ["manager", "despacho", "salon"],
    pin: true,
    View: Orders,
  },
  {
    key: "cocina",
    label: "Cocina",
    icon: ChefHat,
    group: day,
    module: "orders",
    who: ["manager", "despacho", "cocina"],
    View: Kitchen,
  },
  {
    key: "caja",
    label: "Caja",
    icon: Banknote,
    group: day,
    module: "orders",
    who: ["manager", "despacho"],
    View: Cash,
  },
  {
    key: "bitacora",
    label: "Bitácora",
    icon: History,
    group: day,
    module: "orders",
    who: ["manager", "despacho"],
    View: Logbook,
  },
  {
    key: "reservas",
    label: "Reservas",
    icon: CalendarDays,
    group: day,
    module: "reservations",
    who: ["manager", "salon", "recepcion"],
    pin: true,
    View: Reservations,
  },
  {
    key: "premios",
    label: "Premios",
    icon: Gift,
    group: day,
    module: "loyalty",
    who: ["manager", "despacho", "salon", "recepcion"],
    View: Loyalty,
  },
  {
    key: "cuenta",
    label: "Mi cuenta",
    icon: Settings2,
    group: "Cuenta",
    who: ["manager", "despacho", "salon", "recepcion", "cocina"],
    View: AccountSection,
  },
  {
    key: "plataforma",
    label: "Plataforma",
    icon: Settings2,
    group: "Ruta Lojana",
    who: ["superadmin"],
    View: Platform,
  },
];

const waitingOrders = (list?: Order[]) => list?.filter((o) => o.status === "pending").length;
const waitingReservations = (list?: Reservation[]) =>
  list?.filter((r) => r.status === "pending" && isoDay(new Date(r.reserved_for)) >= isoDay())
    .length;
const inKitchen = (list?: Order[]) =>
  list?.filter(
    (o) => o.status !== "pending" && o.status !== "cancelled" && o.kitchen_status === "queued",
  ).length;

export function Business({
  ctx,
  tenantId,
  section,
}: {
  ctx: AdminContext;
  tenantId: string;
  section?: string;
}) {
  const client = useMemo(() => ctx.client(tenantId), [ctx, tenantId]);
  const loaded = useAsync(
    () => client.get("/api/tenants/{tenant}", { params: { tenant: tenantId } }),
    [client, tenantId],
  );
  const [saved, setSaved] = useState<TenantDetail>();
  const [picking, setPicking] = useState(false);
  const tenant = saved ?? loaded.data;

  const { user } = ctx;
  const superadmin = user.role === "superadmin";
  const jobs = jobsOf(user);
  const who: Who[] = superadmin ? ["manager", "superadmin"] : jobs.length ? jobs : ["manager"];
  const has = (m: string) => !!tenant?.modules.includes(m);
  // Lo del otro local ni suena ni se cuenta aquí.
  const filter = usePlaceFilter(tenant, user);
  const orders = useOrders(client, has("orders"), jobs.length ? jobs : ["manager"], filter.shows);
  const reservations = useReservations(
    client,
    has("reservations") && does(user, "salon", "recepcion"),
    filter.shows,
  );

  const pending = waitingOrders(orders.data?.filter(filter.shows));
  useEffect(() => {
    if (tenant) document.title = `${pending ? `(${pending}) ` : ""}${tenant.display_name} | admin`;
  }, [tenant, pending]);

  // Se abrió sin internet: en cuanto vuelva, entra sola.
  const stuck = !!loaded.error && !tenant;
  const { reload } = loaded;
  useEffect(() => {
    if (!stuck) return;
    const again = () => void reload();
    const timer = setInterval(again, 8000);
    addEventListener("online", again);
    return () => {
      clearInterval(timer);
      removeEventListener("online", again);
    };
  }, [stuck, reload]);

  if (loaded.error && !tenant)
    return (
      <main className="p-6">
        <LoadError error={loaded.error} retry={loaded.reload} />
      </main>
    );
  if (!tenant)
    return (
      <main className="p-6">
        <Skeleton className="h-60" />
      </main>
    );

  const main = jobs[0];
  const isMain = (s: Section) => !main || s.who.includes(main);
  // Primero lo de su puesto principal: eso queda en la barra de abajo del celular.
  const available = sections
    .filter((s) => s.who.some((x) => who.includes(x)) && (!s.module || has(s.module)))
    .sort((a, b) => Number(isMain(b)) - Number(isMain(a)));
  // Quien despacha empieza en sus pedidos; los demás, en la primera de su menú.
  const start = main === "despacho" ? available.find((s) => s.key === "pedidos") : undefined;
  const current = available.find((s) => s.key === section) ?? start ?? available[0]!;
  const counts: Record<string, number | undefined> = {
    pedidos: pending,
    cocina: inKitchen(orders.data?.filter(filter.shows)),
    reservas: waitingReservations(reservations.data?.filter(filter.shows)),
  };
  const [status, tone] = tenantStatus[tenant.status];
  const link =
    "inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline";
  return (
    <Layout
      ctx={ctx}
      title={tenant.display_name}
      current={current.key}
      nav={available.map((s) => ({
        key: s.key,
        label: s.label,
        icon: s.icon,
        group: s.group,
        pin: s.pin && isMain(s),
        href: businessHref(tenantId, s.key),
        count: counts[s.key],
      }))}
      account={
        available.some((s) => s.key === "cuenta") ? businessHref(tenantId, "cuenta") : undefined
      }
      place={
        filter.many || filter.only ? (
          <PlaceCapsule filter={filter} onPick={() => setPicking(true)} />
        ) : undefined
      }
      top={
        <span className="flex shrink-0 flex-wrap items-center gap-x-4">
          {superadmin && (
            <a href="#/" className={link}>
              <ArrowLeft aria-hidden="true" className="size-4" /> Negocios
            </a>
          )}
          {tenant.status === "active" ? (
            <a href={siteUrl(tenant)} target="_blank" rel="noreferrer" className={link}>
              Ver sitio <ExternalLink aria-hidden="true" className="size-4" />
            </a>
          ) : (
            <Badge tone={tone}>{status}</Badge>
          )}
        </span>
      }
    >
      {tenant.status !== "active" && (
        <div className="mb-5">
          <Notice tone="warn">
            El sitio no está visible para los clientes.
            {!superadmin && " Puedes consultar tus datos, pero no hacer cambios."}
          </Notice>
        </div>
      )}
      <PlaceSheet filter={filter} open={picking} onClose={() => setPicking(false)} />
      <Signals offline={orders.offline || reservations.offline} listens={isLive(current.key)} />
      <ReadOnly value={tenant.status !== "active" && !superadmin}>
        <current.View
          key={current.key}
          ctx={ctx}
          client={client}
          tenant={tenant}
          onTenant={setSaved}
          orders={orders}
          reservations={reservations}
        />
      </ReadOnly>
    </Layout>
  );
}

/** Pantallas que se dejan abiertas esperando un aviso. */
const isLive = (key: string) => ["salon", "pedidos", "cocina", "reservas"].includes(key);

/** Lo que haría perder un pedido sin que nadie lo note: sin internet, o sin sonido. */
function Signals({ offline, listens }: { offline: boolean; listens: boolean }) {
  const sounds = useSoundReady();
  if (offline)
    return (
      <div
        role="alert"
        className="sticky top-[calc(var(--rl-top)+0.5rem)] z-10 mb-5 lg:top-2 flex items-center gap-3 rounded-card bg-red-700 px-4 py-3 text-white shadow-float"
      >
        <WifiOff aria-hidden="true" className="size-6 shrink-0" />
        <p className="leading-snug">
          <strong>Sin conexión.</strong> Lo nuevo no está llegando a esta pantalla. Se conecta sola
          cuando vuelva el internet.
        </p>
      </div>
    );
  if (!listens || sounds) return null;
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3">
      <p className="flex min-w-0 items-center gap-3">
        <Volume2 aria-hidden="true" className="size-6 shrink-0 text-primary" />
        Toca una vez para que los avisos suenen en este equipo.
      </p>
      <Button safe size="sm" onClick={unlockSound}>
        Activar sonido
      </Button>
    </div>
  );
}
