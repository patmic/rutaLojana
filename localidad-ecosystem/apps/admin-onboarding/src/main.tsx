import { AdminGate, type AdminContext } from "@localidad/site-kit/admin";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Agency } from "./Agency";
import { Business } from "./Business";
import { useRoute } from "./route";
import "./styles.css";

function Panel({ ctx }: { ctx: AdminContext }) {
  const route = useRoute();
  useEffect(() => {
    void scrollTo({ top: 0 });
  }, [route.tenant, route.section]);
  // Quien trabaja en un negocio solo tiene el suyo; la API también lo impone.
  const tenant = ctx.user.role === "superadmin" ? route.tenant : ctx.user.tenant_id;
  return tenant ? (
    <Business key={tenant} ctx={ctx} tenantId={tenant} section={route.section} />
  ) : (
    <Agency ctx={ctx} page={route.section} />
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AdminGate app="admin-onboarding" title="Entra a tu panel">
      {(ctx) => <Panel ctx={ctx} />}
    </AdminGate>
  </StrictMode>,
);
