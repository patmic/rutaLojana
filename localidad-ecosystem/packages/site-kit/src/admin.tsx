import {
  ApiClient,
  ApiError,
  runtimeConfig,
  type AccessProfile,
  type DemoProfile,
  type Session,
} from "@localidad/api-sdk";
import { Button, Notice, TextField, Toaster, useAction, useAsync } from "@localidad/design-system";
import { Telemetry } from "@localidad/telemetry-sdk";
import { ArrowRight } from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { read, Store, write } from "./store";

type Saved = Session & { expires: number };

const KEY = "rl:admin";
const PROFILE = "rl:admin-profile";
const MINUTE = 60_000;
/** La sesión dura una hora; con menos de esto se renueva sola mientras se usa. */
const RENEW_BEFORE = 30 * MINUTE;

const inTab = () => sessionStorage;
const inDevice = () => localStorage;

/** Sesión del superAdmin, del gerente de un negocio o de su equipo. */
class AdminSession extends Store {
  user: Saved | null;
  notice = "";
  /** Recordar en este equipo: la tableta de la cocina no pide entrar cada día. */
  private remember: boolean;
  private renewing = false;

  constructor(
    private readonly app: string,
    private readonly telemetry: Telemetry,
  ) {
    super();
    const saved = read<Saved>(KEY, inTab) ?? read<Saved>(KEY, inDevice);
    this.remember = read<Saved>(KEY, inDevice) !== null;
    this.user = saved && saved.expires > Date.now() ? saved : null;
  }

  client(tenantId?: string) {
    return new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      tenantId,
      getToken: () => this.token(),
      onUnauthorized: () => {
        this.signOut("Tu sesión terminó. Entra de nuevo.");
        return false;
      },
      onRequest: (r) => this.telemetry.request(this.app, r),
    });
  }

  private token() {
    if (!this.user) return null;
    if (this.user.expires <= Date.now()) {
      this.signOut("Tu sesión terminó. Entra de nuevo.");
      return null;
    }
    if (this.user.expires - Date.now() < RENEW_BEFORE) void this.renew();
    return this.user.access_token;
  }

  async renew() {
    if (this.renewing || !this.user || this.user.expires - Date.now() > RENEW_BEFORE) return;
    this.renewing = true;
    const { access_token } = this.user;
    const api = new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      getToken: () => access_token,
    });
    try {
      this.save(await api.post("/api/auth/refresh", undefined));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        this.signOut("Tu sesión terminó. Entra de nuevo.");
      }
    } finally {
      this.renewing = false;
    }
  }

  async signIn(email: string, password: string, remember: boolean, profile?: AccessProfile) {
    const session = await this.client().post("/api/auth/login", { email, password, profile });
    this.remember = remember;
    this.notice = "";
    this.save(session);
  }

  demoProfiles() {
    return this.client().get("/api/auth/demo");
  }

  async quickSignIn(email: string) {
    const session = await this.client().post("/api/auth/demo", { email });
    this.remember = false;
    this.notice = "";
    this.save(session);
  }

  signOut(notice = "") {
    this.user = null;
    this.notice = notice;
    write(KEY, null, inTab);
    write(KEY, null, inDevice);
    this.emit();
  }

  private save(session: Session) {
    this.user = { ...session, expires: Date.now() + (session.expires_in - 30) * 1000 };
    write(KEY, this.user, this.remember ? inDevice : inTab);
    this.emit();
  }
}

const jobNames: Record<string, string> = {
  despacho: "Despachos",
  salon: "Salón",
  cocina: "Cocina",
};

/** Con qué perfil se entró. */
export const profileName = ({ role, job }: Pick<Session, "role" | "job">) =>
  role === "superadmin" ? "superAdmin" : role === "tenant_admin" ? "Gerente" : jobNames[job];

export interface AdminContext {
  user: Session;
  /** Cliente HTTP; con tenantId opera sobre ese negocio. */
  client: (tenantId?: string) => ApiClient;
  signOut: () => void;
}

/** Pide correo y contraseña antes de mostrar un panel. */
export function AdminGate({
  app,
  title,
  superadminOnly,
  profiles,
  children,
}: {
  app: string;
  title: string;
  superadminOnly?: boolean;
  /** Pide elegir Despachos o Gerente. */
  profiles?: boolean;
  children: (ctx: AdminContext) => ReactNode;
}) {
  const session = useMemo(() => {
    const telemetry = new Telemetry(runtimeConfig().apiUrl, app);
    telemetry.start();
    return new AdminSession(app, telemetry);
  }, [app]);
  useSyncExternalStore(session.subscribe, session.getVersion);
  const { user } = session;

  // La pantalla de la cocina puede pasar horas sin que nadie la toque.
  useEffect(() => {
    const timer = setInterval(() => void session.renew(), 5 * MINUTE);
    return () => clearInterval(timer);
  }, [session]);

  // Renovar cambia el token, no quién entró: las pantallas abiertas no se recargan.
  const who = user && `${user.email}|${user.role}|${user.tenant_id}`;
  const ctx = useMemo<AdminContext | null>(
    () =>
      who
        ? {
            user: session.user!,
            client: (tenantId) => session.client(tenantId),
            signOut: () => session.signOut(),
          }
        : null,
    [session, who],
  );

  if (ctx && superadminOnly && ctx.user.role !== "superadmin") {
    return (
      <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-4 p-6">
        <Notice tone="warn">Este panel es solo para el superAdmin.</Notice>
        <Button onClick={ctx.signOut}>Entrar con otra cuenta</Button>
      </main>
    );
  }
  return (
    <>
      {ctx ? (
        children(ctx)
      ) : (
        <Login
          title={title}
          session={session}
          superadminOnly={superadminOnly}
          profiles={profiles}
        />
      )}
      <Toaster />
    </>
  );
}

function Login({
  title,
  session,
  superadminOnly,
  profiles,
}: {
  title: string;
  session: AdminSession;
  superadminOnly?: boolean;
  profiles?: boolean;
}) {
  const [profile, setProfile] = useState<AccessProfile>(
    () => read<AccessProfile>(PROFILE) ?? "despacho",
  );
  const choose = (p: AccessProfile) => {
    setProfile(p);
    write(PROFILE, p);
  };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() =>
      session.signIn(email.trim(), password, remember, profiles ? profile : undefined),
    );
  };
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-primary text-on-primary lg:block">
        <Mountains />
        <p className="relative max-w-lg p-14 font-heading text-5xl font-bold leading-[1.05]">
          Tu negocio, tus pedidos y tus clientes en un solo lugar
        </p>
      </div>
      <div className="mx-auto grid w-full max-w-md content-center gap-6 p-6">
        <div>
          <p className="font-heading text-xl font-bold text-primary">Ruta Lojana</p>
          <h1 className="text-4xl font-bold">{title}</h1>
        </div>
        <form onSubmit={submit} className="grid gap-4">
          {session.notice && <Notice tone="warn">{session.notice}</Notice>}
          {profiles && (
            <fieldset>
              <legend className="mb-1 text-sm font-semibold">Perfil</legend>
              <div className="grid grid-cols-2 gap-3">
                {accessProfiles.map((p) => (
                  <label
                    key={p.key}
                    className="flex min-h-12 cursor-pointer items-center gap-3 rounded-control border border-line bg-surface px-4 font-semibold has-checked:border-primary has-checked:bg-primary/8"
                  >
                    <input
                      type="radio"
                      name="profile"
                      value={p.key}
                      checked={profile === p.key}
                      onChange={() => choose(p.key)}
                      className="size-5 accent-primary"
                    />
                    {p.label}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted">
                {accessProfiles.find((p) => p.key === profile)?.hint}
              </p>
            </fieldset>
          )}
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
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="size-5"
            />
            Recordarme en este equipo
          </label>
          {error && <Notice tone="bad">{error}</Notice>}
          <Button type="submit" busy={busy}>
            Entrar
          </Button>
        </form>
        <QuickAccess
          session={session}
          superadminOnly={superadminOnly}
          profile={profiles ? profile : undefined}
        />
      </div>
    </main>
  );
}

const accessProfiles: { key: AccessProfile; label: string; hint: string }[] = [
  {
    key: "despacho",
    label: "Despachos",
    hint: "Recibe los pedidos, los pasa por la cocina, los entrega y los cobra.",
  },
  {
    key: "gerente",
    label: "Gerente",
    hint: "Personaliza el menú, las promociones, la apariencia, los locales y el equipo.",
  },
];

/** Perfiles de demostración que entran con un toque. En producción no hay ninguno. */
function QuickAccess({
  session,
  superadminOnly,
  profile,
}: {
  session: AdminSession;
  superadminOnly?: boolean;
  profile?: AccessProfile;
}) {
  const { busy, error, run } = useAction();
  // Si falla, el ingreso normal sigue disponible.
  const loaded = useAsync<DemoProfile[]>(() => session.demoProfiles(), [session]);
  const profiles = (loaded.data ?? []).filter(
    (p) =>
      p.role === "superadmin" ||
      (!superadminOnly && p.role === (profile === "despacho" ? "tenant_staff" : "tenant_admin")),
  );
  if (profiles.length === 0) return null;
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface p-5">
      <div>
        <h2 className="text-xl font-bold">Acceso rápido de demostración</h2>
        <p className="text-muted">Toca un perfil para entrar, sin escribir contraseña.</p>
      </div>
      <ul className="grid gap-2">
        {profiles.map((p) => (
          <li key={p.email}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => session.quickSignIn(p.email))}
              className="flex w-full items-center gap-3 rounded-control border border-line px-4 py-3 text-left transition hover:border-primary hover:bg-primary/5 disabled:opacity-60"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {p.role === "superadmin"
                    ? "superAdmin"
                    : `${p.role === "tenant_staff" ? "Despachos" : "Gerente"} de ${p.business}`}
                </span>
                <span className="block text-sm text-muted [overflow-wrap:anywhere]">{p.email}</span>
              </span>
              <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-primary" />
            </button>
          </li>
        ))}
      </ul>
      {error && <Notice tone="bad">{error}</Notice>}
    </section>
  );
}

function Mountains() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 520"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 size-full"
      fill="currentColor"
    >
      <path opacity=".08" d="M0 330 170 190l150 100 190-180 210 170 170-90 190 150 120-60v250H0Z" />
      <path opacity=".1" d="M0 410 210 280l170 90 190-130 230 130 170-80 230 120v150H0Z" />
      <path opacity=".12" d="M0 470l240-60 220 40 260-60 230 50 250-40v120H0Z" />
    </svg>
  );
}
