import { runtimeConfig } from "@localidad/api-sdk";
import { ErrorBoundary, Toaster } from "@localidad/design-system";
import { Telemetry } from "@localidad/telemetry-sdk";
import { applyTheme, loadFonts } from "@localidad/theme-templates";
import { StrictMode, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { SiteSession, type MfeProps } from "./session";
import { SignInSheet } from "./sign-in";

/**
 * Muestra un microfrontend sin el shell, para desarrollarlo o probarlo solo:
 * http://localhost:4001/?tenant=el-fogon
 */
export async function runStandalone(module: string, App: ComponentType<MfeProps>) {
  const root = createRoot(document.getElementById("root")!);
  document.body.dataset.mfe = module;
  const tenant = new URLSearchParams(location.search).get("tenant") ?? "tamal-lojano";
  const telemetry = new Telemetry(runtimeConfig().apiUrl, module, tenant);
  telemetry.start();
  try {
    const session = await SiteSession.open(tenant, telemetry);
    applyTheme(session.site.theme);
    loadFonts(session.site.theme);
    root.render(
      <StrictMode>
        <main className="mx-auto max-w-5xl p-4">
          <ErrorBoundary name={module} onError={(e) => telemetry.error(e)}>
            <App session={session} />
          </ErrorBoundary>
        </main>
        <SignInSheet session={session} />
        <Toaster />
      </StrictMode>,
    );
  } catch (e) {
    root.render(<p className="p-6">{(e as Error).message}</p>);
  }
}
