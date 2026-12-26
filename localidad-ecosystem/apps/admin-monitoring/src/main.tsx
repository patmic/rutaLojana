import { AdminGate } from "@localidad/site-kit/admin";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Dashboard } from "./Dashboard";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AdminGate app="admin-monitoring" title="Monitoreo" superadminOnly>
      {(ctx) => <Dashboard ctx={ctx} />}
    </AdminGate>
  </StrictMode>,
);
