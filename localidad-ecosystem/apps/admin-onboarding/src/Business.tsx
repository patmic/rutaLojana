import {
  siteUrl,
  type Order,
  type Reservation,
  type StaffJob,
  type TenantDetail,
} from "@localidad/api-sdk";
import { Badge, LoadError, Notice, ReadOnly, Skeleton, useAsync } from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import {
  ArrowLeft,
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
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Layout } from "./Layout";
import { useOrders, useReservations } from "./live";
import { businessHref } from "./route";
import { AccountSection } from "./sections/Account";
import { Appearance } from "./sections/Appearance";
import { Customers } from "./sections/Customers";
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

export interface LiveProps extends SectionProps {
  orders: ReturnType<typeof useOrders>;
  reservations: ReturnType<typeof useReservations>;
}

type Who = "manager" | StaffJob | "superadmin";
interface Section {
  key: string;
  label: string;
  icon: LucideIcon;
  group: string;
  module?: string;
  who: Who[];
  View: ComponentType<LiveProps>;
}

const business = "Personalizar";
const day = "El día a día";
// El orden es el del menú: la gerencia ve primero lo que personaliza.
const sections: Section[] = [
  { key: "inicio", label: "Inicio", icon: House, group: "", who: ["manager"], View: Home },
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
    key: "pedidos",
    label: "Pedidos",
    icon: ReceiptText,
    group: day,
    module: "orders",
    who: ["manager", "despacho", "salon"],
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
    who: ["manager", "salon"],
    View: Reservations,
  },
  {
    key: "premios",
    label: "Premios",
    icon: Gift,
    group: day,
    module: "loyalty",
    who: ["manager", "despacho", "salon"],
    View: Loyalty,
  },
  {
    key: "cuenta",
    label: "Mi cuenta",
    icon: Settings2,
    group: "Cuenta",
    who: ["manager", "despacho", "salon", "cocina"],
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
  const tenant = saved ?? loaded.data;

  const { role, job } = ctx.user;
  const superadmin = role === "superadmin";
  const who: Who[] = superadmin
    ? ["manager", "superadmin"]
    : role === "tenant_admin"
      ? ["manager"]
      : [job as StaffJob];
  const has = (m: string) => !!tenant?.modules.includes(m);
  const orders = useOrders(client, has("orders"));
  const reservations = useReservations(client, has("reservations") && (!job || job === "salon"));

  const pending = waitingOrders(orders.data);
  useEffect(() => {
    if (tenant) document.title = `${pending ? `(${pending}) ` : ""}${tenant.display_name} | admin`;
  }, [tenant, pending]);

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

  const available = sections.filter(
    (s) => s.who.some((x) => who.includes(x)) && (!s.module || has(s.module)),
  );
  const current = available.find((s) => s.key === section) ?? available[0]!;
  const counts: Record<string, number | undefined> = {
    pedidos: pending,
    cocina: inKitchen(orders.data),
    reservas: waitingReservations(reservations.data),
  };
  const [status, tone] = tenantStatus[tenant.status];
  const link =
    "inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline";
  return (
    <Layout
      ctx={ctx}
      title={tenant.display_name}
      current={current.key}
      nav={available.map(({ key, label, icon, group }) => ({
        key,
        label,
        icon,
        group,
        href: businessHref(tenantId, key),
        count: counts[key],
      }))}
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
