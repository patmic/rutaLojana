import {
  ApiClient,
  ApiError,
  runtimeConfig,
  type AccessProfile,
  type DemoProfile,
  type Session,
  type StaffJob,
} from "@localidad/api-sdk";
import { Button, Notice, TextField, Toaster, useAction, useAsync } from "@localidad/design-system";
import { Logo } from "@localidad/design-system/logo";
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
/** Lo que el servidor acepta renovar: el celular del equipo pasa guardado los días libres. */
const KEEP = 7 * 24 * 60 * MINUTE;
/** Cada cuánto se pregunta si le cambiaron el puesto o el local, o si ya no trabaja aquí. */
const CHECK_EVERY = 10 * MINUTE;

const inTab = () => sessionStorage;
const inDevice = () => localStorage;

/** Pedidos a medio tomar y lo que la cocina tenía a la vista. */
const leftovers = () => Object.keys(localStorage).filter((k) => /^rl:(borrador|cocina)/.test(k));
/** Lo que se perdería al cerrar la sesión: un pedido sin enviar, o un paso tocado sin internet. */
export const hasUnsent = () => leftovers().some((k) => /^rl:(borrador|cocina-pasos):/.test(k));

/** Sesión del superAdmin, de la gerencia de un negocio o de su equipo. */
class AdminSession extends Store {
  user: Saved | null;
  notice = "";
  /** Recordar en este equipo: la tableta de la cocina no pide entrar cada día. */
  private remember: boolean;
  private renewing: Promise<void> | null = null;
  private checked = 0;

  constructor(
    private readonly app: string,
    private readonly telemetry: Telemetry,
  ) {
    super();
    const kept = read<Saved>(KEY, inTab) ?? read<Saved>(KEY, inDevice);
    // Lo guardado por una versión anterior no trae los puestos ni los locales.
    const saved = kept && { ...kept, other_jobs: kept.other_jobs ?? [], places: kept.places ?? [] };
    this.remember = read<Saved>(KEY, inDevice) !== null;
    const late = saved?.role === "superadmin" ? 0 : KEEP;
    this.user = saved && saved.expires + late > Date.now() ? saved : null;
    // Su puesto o sus locales pudieron cambiar desde la última vez.
    if (this.user) void this.renew(true);
  }

  client(tenantId?: string) {
    return new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      tenantId,
      getToken: () => this.token(),
      // Pudo vencer con el celular guardado: antes de sacarlo, se intenta renovar.
      onUnauthorized: async () => {
        await this.renew(true);
        return !!this.user && this.user.expires > Date.now();
      },
      onRequest: (r) => this.telemetry.request(this.app, r),
    });
  }

  private async token() {
    if (!this.user) return null;
    if (this.user.expires <= Date.now()) {
      await this.renew(true);
      if (!this.user) return null;
      // Sin internet no se renueva, y tampoco es motivo para sacarlo.
      if (this.user.expires <= Date.now())
        throw new ApiError(
          0,
          "network",
          "No hay conexión con el servidor. Revisa tu internet.",
          "",
        );
    } else if (this.user.expires - Date.now() < RENEW_BEFORE) void this.renew();
    return this.user.access_token;
  }

  /** Cambia el token por otro. Si se pide a la vez desde varios lados, es una sola petición. */
  renew(now = false) {
    if (!this.user) return Promise.resolve();
    const due =
      this.user.expires - Date.now() < RENEW_BEFORE || Date.now() - this.checked > CHECK_EVERY;
    if (!now && !due) return Promise.resolve();
    this.renewing ??= this.swap(this.user.access_token).finally(() => {
      this.renewing = null;
    });
    return this.renewing;
  }

  private async swap(access_token: string) {
    const api = new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      getToken: () => access_token,
    });
    try {
      const session = await api.post("/api/auth/refresh", undefined);
      // Mientras tanto pudo cerrar la sesión, o entrar otra persona.
      if (this.user?.access_token === access_token) this.save(session);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        this.signOut("Tu sesión terminó. Entra de nuevo.");
      }
    }
  }

  async signIn(email: string, password: string, remember: boolean, profile?: AccessProfile) {
    const session = await this.client().post("/api/auth/login", { email, password, profile });
    this.remember = remember;
    this.notice = "";
    this.save(session);
  }

  async rename(name: string) {
    this.save(await this.client().put("/api/auth/name", { name }));
  }

  /** Las sesiones de otros equipos se cortan; esta sigue con el token nuevo. */
  async changePassword(current_password: string, new_password: string) {
    this.save(await this.client().put("/api/auth/password", { current_password, new_password }));
  }

  demoProfiles() {
    return this.client().get("/api/auth/demo");
  }

  async quickSignIn(email: string) {
    const session = await this.client().post("/api/auth/demo", { email });
    this.remember = session.role === "tenant_staff";
    this.notice = "";
    this.save(session);
  }

  signOut(notice = "") {
    // Quien cierra su sesión deja el equipo para otra persona: lo suyo no se queda. Si la
    // sesión se venció sola, al volver a entrar sigue donde estaba.
    if (!notice) for (const key of leftovers()) write(key, null);
    this.user = null;
    this.notice = notice;
    write(KEY, null, inTab);
    write(KEY, null, inDevice);
    this.emit();
  }

  private save(session: Session) {
    this.checked = Date.now();
    this.user = { ...session, expires: Date.now() + (session.expires_in - 30) * 1000 };
    write(KEY, this.user, this.remember ? inDevice : inTab);
    this.emit();
  }
}

export const jobNames: Record<StaffJob, string> = {
  despacho: "Despacho y caja",
  salon: "Mesero",
  recepcion: "Recepción",
  cocina: "Cocina",
};

type Worker = Pick<Session, "role" | "job" | "other_jobs">;

/** Con qué perfil se entró. Del equipo, su puesto principal. */
export const profileName = ({ role, job }: Pick<Session, "role" | "job">) =>
  role === "superadmin"
    ? "superAdmin"
    : role === "tenant_admin"
      ? "Gerencia"
      : jobNames[job as StaffJob];

/** Sus puestos, primero el principal. La gerencia no tiene ninguno: lo ve todo. */
export const jobsOf = (u: Worker) => (u.job ? [u.job as StaffJob, ...u.other_jobs] : []);

/** Si le toca eso por alguno de sus puestos. A la gerencia le toca todo. */
export const does = (u: Worker, ...jobs: StaffJob[]) =>
  !u.job || jobsOf(u).some((j) => jobs.includes(j));

export interface AdminContext {
  user: Session;
  /** Cliente HTTP; con tenantId opera sobre ese negocio. */
  client: (tenantId?: string) => ApiClient;
  signOut: () => void;
  /** Cómo se llama quien administra: así firma en la bitácora y en la caja. */
  rename: (name: string) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
}

/** Pide correo y contraseña antes de mostrar un panel. */
export function AdminGate({
  app,
  title,
  profiles,
  children,
}: {
  app: string;
  title: string;
  /** Pide elegir Equipo o Gerencia. */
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
    // Los navegadores duermen los relojes de una página guardada: al volver, se pregunta.
    const back = () => document.visibilityState === "visible" && void session.renew();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [session]);

  // Renovar cambia el token, no quién entró: las pantallas abiertas no se recargan.
  const who =
    user &&
    [user.email, user.role, user.tenant_id, user.name, ...jobsOf(user), "", ...user.places].join(
      "|",
    );
  const ctx = useMemo<AdminContext | null>(
    () =>
      who
        ? {
            user: session.user!,
            client: (tenantId) => session.client(tenantId),
            signOut: () => session.signOut(),
            rename: (name) => session.rename(name),
            changePassword: (current, next) => session.changePassword(current, next),
          }
        : null,
    [session, who],
  );

  return (
    <>
      {ctx ? children(ctx) : <Login title={title} session={session} profiles={profiles} />}
      <Toaster />
    </>
  );
}

function Login({
  title,
  session,
  profiles,
}: {
  title: string;
  session: AdminSession;
  profiles?: boolean;
}) {
  // Un equipo que recuerda el nombre anterior, "gerente", sigue en Gerencia.
  const [profile, setProfile] = useState<AccessProfile>(() =>
    (read<string>(PROFILE) ?? "despacho") === "despacho" ? "despacho" : "gerencia",
  );
  const choose = (p: AccessProfile) => {
    setProfile(p);
    write(PROFILE, p);
  };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // El equipo entra y sale de la app todo el turno, casi siempre en su propio celular.
  const [keep, setKeep] = useState<boolean>();
  const remember = keep ?? (!!profiles && profile === "despacho");
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() =>
      session.signIn(email.trim(), password, remember, profiles ? profile : undefined),
    );
  };
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-center gap-3 px-5 py-3 [--rl-control:2.75rem]">
      {/* El logo cede altura para que todo quepa en una sola pantalla. */}
      <div className="grid justify-items-center gap-1">
        <Logo className="h-[clamp(5.5rem,calc(100dvh-42.5rem),11rem)] w-auto" />
        <h1 className="text-2xl font-bold text-primary">
          Ruta Lojana<span className="sr-only">, {title}</span>
        </h1>
      </div>
      <form onSubmit={submit} className="grid gap-3">
        {session.notice && <Notice tone="warn">{session.notice}</Notice>}
        {profiles && (
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">Perfil</legend>
            <div className="grid grid-cols-2 gap-3">
              {accessProfiles.map((p) => (
                <label
                  key={p.key}
                  className="flex min-h-(--rl-control) cursor-pointer items-center gap-3 rounded-control border border-line bg-surface px-4 font-semibold has-checked:border-primary has-checked:bg-primary/8"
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
        <label className="flex min-h-9 cursor-pointer items-center gap-3 justify-self-start">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setKeep(e.target.checked)}
            className="size-5"
          />
          No pedirme la clave en este equipo
        </label>
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" busy={busy}>
          Entrar
        </Button>
      </form>
      <QuickAccess session={session} profile={profiles ? profile : undefined} />
    </main>
  );
}

const accessProfiles: { key: AccessProfile; label: string }[] = [
  { key: "despacho", label: "Equipo" },
  { key: "gerencia", label: "Gerencia" },
];

/** Perfiles de demostración que entran con un toque. En producción no hay ninguno. */
function QuickAccess({ session, profile }: { session: AdminSession; profile?: AccessProfile }) {
  const { busy, error, run } = useAction();
  // Si falla, el ingreso normal sigue disponible.
  const loaded = useAsync<DemoProfile[]>(() => session.demoProfiles(), [session]);
  const profiles = (loaded.data ?? []).filter(
    (p) =>
      p.role === "superadmin" ||
      p.role === (profile === "despacho" ? "tenant_staff" : "tenant_admin"),
  );
  if (profiles.length === 0) return null;
  const enter = (p: DemoProfile) => void run(() => session.quickSignIn(p.email));
  // Un renglón por negocio, con sus puestos: así cabe en una sola pantalla.
  const businesses = [...new Set(profiles.filter((p) => p.job).map((p) => p.business))];
  return (
    <section className="grid gap-2 rounded-card border border-line bg-surface p-3.5">
      <div>
        <h2 className="text-lg font-bold leading-tight">Acceso rápido de demostración</h2>
        <p className="text-sm text-muted">Toca un perfil y entra sin contraseña.</p>
      </div>
      <ul className="grid gap-2">
        {profiles
          .filter((p) => !p.job)
          .map((p) => (
            <li key={p.email}>
              <button
                type="button"
                disabled={busy}
                onClick={() => enter(p)}
                className="flex w-full items-center gap-3 rounded-control border border-line px-4 py-1.5 text-left leading-tight transition hover:border-primary hover:bg-primary/5 disabled:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {p.role === "superadmin" ? "superAdmin" : `Gerencia de ${p.business}`}
                  </span>
                  <span className="block text-sm leading-tight text-muted [overflow-wrap:anywhere]">
                    {p.email}
                  </span>
                </span>
                <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-primary" />
              </button>
            </li>
          ))}
        {businesses.map((business) => (
          <li key={business} className="grid gap-1.5 rounded-control border border-line px-4 py-2">
            <span className="font-semibold leading-tight">{business}</span>
            <span className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {profiles
                .filter((p) => p.job && p.business === business)
                .map((p) => (
                  <button
                    key={p.email}
                    type="button"
                    disabled={busy}
                    onClick={() => enter(p)}
                    className="min-h-10 rounded-control bg-primary/8 px-1 text-sm font-semibold text-primary transition hover:bg-primary/15 disabled:opacity-60"
                  >
                    {p.other_jobs.length ? "Varios puestos" : jobNames[p.job as StaffJob]}
                  </button>
                ))}
            </span>
          </li>
        ))}
      </ul>
      {error && <Notice tone="bad">{error}</Notice>}
    </section>
  );
}
