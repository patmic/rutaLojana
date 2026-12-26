import { AdminGate } from "@localidad/site-kit/admin";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Businesses } from "./Businesses";
import { Business } from "./Business";
import { CreateBusiness } from "./CreateBusiness";
import { Header } from "./Header";
import { useRoute } from "./route";
import "./styles.css";

function App() {
  const route = useRoute();
  return (
    <AdminGate app="admin-onboarding" title="Administración">
      {(ctx) => {
        // El admin de un negocio solo tiene el suyo; la API también lo impone.
        const own = ctx.user.role === "tenant_admin" ? ctx.user.tenant_id : undefined;
        const tenant = own ?? route.tenant;
        return (
          <>
            <Header ctx={ctx} />
            <main className="mx-auto max-w-5xl p-4 pb-16">
              {tenant ? (
                <Business key={tenant} ctx={ctx} tenantId={tenant} section={route.section} />
              ) : route.section === "nuevo" ? (
                <CreateBusiness ctx={ctx} />
              ) : (
                <Businesses ctx={ctx} />
              )}
            </main>
          </>
        );
      }}
    </AdminGate>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
