import { ApiClient, runtimeConfig, type Session } from "@localidad/api-sdk";
import { Button, Card, Notice, TextField, useAction } from "@localidad/design-system";
import { Telemetry } from "@localidad/telemetry-sdk";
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
  return (
    <Login
      title={title}
      notice={expired ? "Tu sesión terminó. Entra de nuevo." : undefined}
      onLogin={async (email, password) => {
        const api = new ApiClient({
          baseUrl: runtimeConfig().apiUrl,
          onRequest: (r) => telemetry.request(app, r),
        });
        const s = await api.post("/api/auth/login", { email, password });
        const saved = { ...s, expires: Date.now() + (s.expires_in - 30) * 1000 };
        sessionStorage.setItem(KEY, JSON.stringify(saved));
        setExpired(false);
        setUser(saved);
      }}
    />
  );
}

function Login({
  title,
  notice,
  onLogin,
}: {
  title: string;
  notice?: string;
  onLogin: (email: string, password: string) => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => onLogin(email.trim(), password));
  };
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-5 p-4">
      <div>
        <p className="font-semibold text-primary">Ruta Lojana</p>
        <h1 className="text-3xl font-bold">{title}</h1>
      </div>
      <Card>
        <form onSubmit={submit} className="grid gap-4">
          {notice && <Notice tone="warn">{notice}</Notice>}
          <TextField
            label="Correo"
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
          <Button type="submit" busy={busy}>
            Entrar
          </Button>
        </form>
      </Card>
    </main>
  );
}
