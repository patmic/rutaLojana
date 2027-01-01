import { Skeleton } from "@localidad/design-system";
import type { AdminContext } from "@localidad/site-kit/admin";
import { Activity, Megaphone, Search, Settings2, Store, TicketPercent, Wallet } from "lucide-react";
import { lazy, Suspense, useEffect } from "react";
import { Payments } from "./agency/Payments";
import { AgencyCoupons } from "./agency/Coupons";
import { Demand } from "./agency/Demand";
import { FeaturedPage } from "./agency/Featured";
import { Password } from "./agency/Password";
import { Businesses } from "./Businesses";
import { CreateBusiness } from "./CreateBusiness";
import { Layout, type NavItem } from "./Layout";

// Los gráficos pesan: solo los descarga quien abre el monitoreo.
const Monitoring = lazy(() => import("./monitoring/Dashboard"));

const pages: Omit<NavItem, "group">[] = [
  { key: "negocios", label: "Negocios", href: "#/negocios", icon: Store },
  { key: "cobros", label: "Cobros", href: "#/cobros", icon: Wallet },
  { key: "cupones", label: "Cupones", href: "#/cupones", icon: TicketPercent },
  { key: "destacados", label: "Destacados", href: "#/destacados", icon: Megaphone },
  { key: "demanda", label: "Demanda", href: "#/demanda", icon: Search },
];

/** Panel de Ruta Lojana: todos los negocios, sus cobros, lo que busca la gente y el monitoreo. */
export function Agency({ ctx, page }: { ctx: AdminContext; page?: string }) {
  useEffect(() => {
    document.title = "Ruta Lojana | admin";
  }, []);
  const nav: NavItem[] = [
    ...pages.map((p) => ({ ...p, group: "" })),
    {
      key: "monitoreo",
      label: "Monitoreo",
      href: "#/monitoreo",
      icon: Activity,
      group: "Sistema",
    },
    { key: "cuenta", label: "Mi cuenta", href: "#/cuenta", icon: Settings2, group: "Sistema" },
  ];
  const current = nav.some((n) => n.key === page) ? page! : "negocios";
  return (
    <Layout ctx={ctx} title="Ruta Lojana" nav={nav} current={current}>
      {page === "nuevo" ? (
        <CreateBusiness ctx={ctx} />
      ) : current === "cobros" ? (
        <Payments ctx={ctx} />
      ) : current === "cupones" ? (
        <AgencyCoupons ctx={ctx} />
      ) : current === "destacados" ? (
        <FeaturedPage ctx={ctx} />
      ) : current === "demanda" ? (
        <Demand ctx={ctx} />
      ) : current === "monitoreo" ? (
        <Suspense fallback={<Skeleton className="h-80" />}>
          <Monitoring ctx={ctx} />
        </Suspense>
      ) : current === "cuenta" ? (
        <Password ctx={ctx} />
      ) : (
        <Businesses ctx={ctx} />
      )}
    </Layout>
  );
}
