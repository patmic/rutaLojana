import { runtimeConfig, type ModuleKey } from "@localidad/api-sdk";
import { ErrorBoundary, Skeleton } from "@localidad/design-system";
import type { MfeProps, SiteSession } from "@localidad/site-kit";
import { loadRemote, registerRemotes } from "@module-federation/runtime";
import { lazy, Suspense, useState, type ComponentType } from "react";

const remoteName = (key: ModuleKey) => `mfe_${key}`;
const moduleName = (key: ModuleKey) => `mfe-${key}`;

/** Registra solo los microfrontends que este negocio tiene autorizados. */
export function registerModules(session: SiteSession) {
  const { remotes } = runtimeConfig();
  registerRemotes(
    session.site.modules.flatMap(({ key }) => {
      const entry = remotes[key];
      if (!entry) return [];
      session.telemetry.registerOrigin(entry, moduleName(key));
      return [{ name: remoteName(key), entry, type: "module" as const }];
    }),
  );
}

/** Trae los módulos cuando la página ya está quieta: las pestañas abren al toque. */
export function preloadModules(session: SiteSession) {
  const { saveData } = (navigator as { connection?: { saveData?: boolean } }).connection ?? {};
  if (saveData) return;
  const timer = setTimeout(() => {
    for (const { key } of session.site.modules) {
      void loadRemote(`${remoteName(key)}/App`).catch(() => {});
    }
  }, 2500);
  return () => clearTimeout(timer);
}

function lazyRemote(key: ModuleKey, session: SiteSession) {
  return lazy(async () => {
    const start = performance.now();
    try {
      const mod = await loadRemote<{ default: ComponentType<MfeProps> }>(`${remoteName(key)}/App`);
      if (!mod) throw new Error("el módulo llegó vacío");
      session.telemetry.remoteLoaded(moduleName(key), performance.now() - start);
      return mod;
    } catch (e) {
      session.telemetry.remoteFailed(moduleName(key), e);
      throw new RemoteLoadError(e);
    }
  });
}

/** Ya se reportó como mf_load_error; no debe contarse otra vez como js_error. */
class RemoteLoadError extends Error {
  constructor(cause: unknown) {
    super("No se pudo cargar el módulo", { cause });
  }
}

export function RemoteModule({
  moduleKey,
  name,
  session,
  quiet,
  onReady,
  onReserved,
}: {
  moduleKey: ModuleKey;
  name: string;
  session: SiteSession;
  /** Contenido extra: mientras carga no reserva espacio. */
  quiet?: boolean;
  onReady?: () => void;
  onReserved?: MfeProps["onReserved"];
}) {
  const [App, setApp] = useState(() => lazyRemote(moduleKey, session));
  return (
    <ErrorBoundary
      name={name.toLowerCase()}
      onError={(e) => {
        onReady?.();
        if (!(e instanceof RemoteLoadError)) session.telemetry.error(e, moduleName(moduleKey));
      }}
      onRetry={() => {
        registerModules(session);
        setApp(() => lazyRemote(moduleKey, session));
      }}
    >
      <Suspense
        fallback={
          quiet ? null : (
            <div className="grid gap-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          )
        }
      >
        <div data-mfe={moduleName(moduleKey)} className="empty:hidden">
          <App session={session} onReady={onReady} onReserved={onReserved} />
        </div>
      </Suspense>
    </ErrorBoundary>
  );
}
