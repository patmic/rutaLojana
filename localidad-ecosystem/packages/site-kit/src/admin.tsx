import { ApiClient, runtimeConfig, type DemoProfile, type Session } from "@localidad/api-sdk";
import { Button, Card, cx, Notice, TextField, useAction, useAsync } from "@localidad/design-system";
import { Telemetry } from "@localidad/telemetry-sdk";
import { ArrowRight } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";

const KEY = "rl:admin";

export interface AdminContext {
  user: Session;
  /** Cliente HTTP; con tenantId opera sobre ese negocio. */
  client: (tenantId?: string) => ApiClient;
  signOut: () => void;
}

function load(): (Session & { expires: number }) | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as
      (Session & { expires: number }) | null;
    return s && s.expires > Date.now() ? s : null;
  } catch {
    return null;
  }
}

/** Pide correo y contraseña antes de mostrar un panel. */
export function AdminGate({
  app,
  title,
  superadminOnly,
  children,
}: {
  app: string;
  title: string;
  superadminOnly?: boolean;
  children: (ctx: AdminContext) => ReactNode;
}) {
  const [user, setUser] = useState(load);
  const [expired, setExpired] = useState(false);
  const telemetry = useMemo(() => {
    const t = new Telemetry(runtimeConfig().apiUrl, app);
    t.start();
    return t;
  }, [app]);

  const ctx = useMemo<AdminContext | null>(() => {
    if (!user) return null;
    const signOut = () => {
      sessionStorage.removeItem(KEY);
      setUser(null);
    };
    return {
      user,
      signOut,
      client: (tenantId) =>
        new ApiClient({
          baseUrl: runtimeConfig().apiUrl,
          tenantId,
          getToken: () => user.access_token,
          onUnauthorized: () => {
            setExpired(true);
            signOut();
            return false;
          },
          onRequest: (r) => telemetry.request(app, r),
        }),
    };
  }, [user, telemetry, app]);

  if (ctx && superadminOnly && ctx.user.role !== "superadmin") {
    return (
      <main className="mx-auto grid max-w-sm gap-4 p-6">
        <Notice tone="warn">Este panel es solo para el superAdmin.</Notice>
        <Button onClick={ctx.signOut}>Entrar con otra cuenta</Button>
      </main>
    );
  }
  if (ctx) return children(ctx);
  const api = new ApiClient({
    baseUrl: runtimeConfig().apiUrl,
    onRequest: (r) => telemetry.request(app, r),
  });
  const enter = (s: Session) => {
    const saved = { ...s, expires: Date.now() + (s.expires_in - 30) * 1000 };
    sessionStorage.setItem(KEY, JSON.stringify(saved));
    setExpired(false);
    setUser(saved);
  };
  return (
    <Login
      title={title}
      superadminOnly={superadminOnly}
      notice={expired ? "Tu sesión terminó. Entra de nuevo." : undefined}
      loadProfiles={() => api.get("/api/auth/demo")}
      onLogin={async (email, password) =>
        enter(await api.post("/api/auth/login", { email, password }))
      }
      onQuickLogin={async (email) => enter(await api.post("/api/auth/demo", { email }))}
    />
  );
}

function Login({
  title,
  superadminOnly,
  notice,
  loadProfiles,
  onLogin,
  onQuickLogin,
}: {
  title: string;
  superadminOnly?: boolean;
  notice?: string;
  loadProfiles: () => Promise<DemoProfile[]>;
  onLogin: (email: string, password: string) => Promise<void>;
  onQuickLogin: (email: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const quick = useAction();
  // Si falla, el ingreso normal sigue disponible.
  const profiles = (useAsync(loadProfiles, []).data ?? []).filter(
    (p) => !superadminOnly || p.role === "superadmin",
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => onLogin(email.trim(), password));
  };
  return (
    <main
      className={cx(
        "mx-auto grid min-h-dvh content-center gap-5 p-4 sm:p-6",
        profiles.length ? "max-w-md lg:max-w-5xl" : "max-w-md",
      )}
    >
      <p className="font-semibold text-primary">Ruta Lojana · {title}</p>
      <div className={cx("grid gap-5", profiles.length > 0 && "lg:grid-cols-2")}>
        <Card className="sm:p-7">
          <h1 className="text-3xl font-bold">Ingresar</h1>
          <p className="mt-1 text-muted">
            {superadminOnly
              ? "Accede como superAdmin."
              : "Accede como superAdmin o administrador de un negocio."}
          </p>
          <form onSubmit={submit} className="mt-6 grid gap-4">
            {notice && <Notice tone="warn">{notice}</Notice>}
            <TextField
              label="Correo electrónico"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <TextField
              label="Contraseña"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {error && <Notice tone="bad">{error}</Notice>}
            <Button type="submit" busy={busy} disabled={quick.busy}>
              Ingresar
            </Button>
          </form>
        </Card>
        {profiles.length > 0 && (
          <Card className="sm:p-7">
            <h2 className="text-2xl font-bold">Acceso rápido de demostración</h2>
            <p className="mt-1 text-muted">Toca un perfil para entrar, sin escribir contraseña.</p>
            <ul className="mt-6 grid gap-3">
              {profiles.map((p) => (
                <li key={p.email}>
                  <button
                    type="button"
                    disabled={busy || quick.busy}
                    onClick={() => void quick.run(() => onQuickLogin(p.email))}
                    className="flex w-full items-center gap-3 rounded-control border border-line px-4 py-3 text-left transition hover:border-primary hover:bg-primary/5 disabled:opacity-60"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">
                        {p.role === "superadmin" ? "superAdmin" : `Administrador de ${p.business}`}
                      </span>
                      <span className="block text-sm text-muted">
                        {p.role === "superadmin"
                          ? "Todos los negocios y el monitoreo"
                          : "Solo su negocio"}
                      </span>
                      <span className="block text-sm text-muted [overflow-wrap:anywhere]">
                        {p.email}
                      </span>
                    </span>
                    <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-primary" />
                  </button>
                </li>
              ))}
            </ul>
            {quick.error && (
              <div className="mt-3">
                <Notice tone="bad">{quick.error}</Notice>
              </div>
            )}
          </Card>
        )}
      </div>
    </main>
  );
}
