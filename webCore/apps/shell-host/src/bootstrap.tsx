import { ApiError, runtimeConfig } from "@localidad/api-sdk";
import { buttonClass } from "@localidad/design-system";
import { SiteSession, startLite } from "@localidad/site-kit";
import { Telemetry } from "@localidad/telemetry-sdk";
import { applyTheme, loadFonts } from "@localidad/theme-templates";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerModules } from "./remotes";
import { SitePage } from "./SitePage";
import "./styles.css";
import { resolveTenant } from "./tenant";

startLite();
const root = createRoot(document.getElementById("root")!);

function Message({ title, text }: { title: string; text: string }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center justify-items-start gap-4 p-6">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="text-lg text-muted">{text}</p>
      <a className={buttonClass()} href={runtimeConfig().portalUrl} target="_top">
        Ver todos los negocios
      </a>
    </main>
  );
}

async function start() {
  try {
    const tenantId = await resolveTenant();
    if (!tenantId) {
      root.render(
        <Message
          title="Elige un negocio"
          text="Esta dirección no corresponde a ningún negocio de Ruta Lojana."
        />,
      );
      return;
    }
    const telemetry = new Telemetry(runtimeConfig().apiUrl, "shell-host", tenantId);
    telemetry.start();
    const session = await SiteSession.open(tenantId, telemetry);
    applyTheme(session.site.theme);
    loadFonts(session.site.theme);
    document.title = session.site.display_name;
    registerModules(session);
    root.render(
      <StrictMode>
        <SitePage session={session} />
      </StrictMode>,
    );
  } catch (e) {
    const unavailable = e instanceof ApiError && (e.status === 403 || e.status === 404);
    root.render(
      unavailable ? (
        <Message title="Negocio no disponible" text={e.message} />
      ) : (
        <Message
          title="No pudimos abrir el sitio"
          text="Revisa tu conexión e intenta de nuevo en un momento."
        />
      ),
    );
  }
}

void start();
