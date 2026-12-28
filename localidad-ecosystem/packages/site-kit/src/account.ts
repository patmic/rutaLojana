import { ApiClient, ApiError, runtimeConfig, type Session } from "@localidad/api-sdk";
import type { Telemetry } from "@localidad/telemetry-sdk";
import { read, Store, write } from "./store";

type Saved = Session & { expires: number };

const KEY = "rl:cliente";
const DAY = 24 * 60 * 60 * 1000;
/** Cada visita, una vez al día, vuelve a contar el plazo desde cero. */
const RENEW_AFTER = DAY;

const save = (s: Session): Saved => {
  const saved = { ...s, expires: Date.now() + (s.expires_in - 60) * 1000 };
  write(KEY, saved);
  return saved;
};

/**
 * Cuenta del cliente. Es una sola para toda la ruta: el portal y los negocios se
 * abren en la misma dirección y comparten lo guardado, así que se entra una vez.
 */
export class Account extends Store {
  customer: Saved | null;
  /** Texto que explica por qué se pide entrar; null con la hoja cerrada. */
  signInReason: string | null = null;

  private pending: ((signedIn: boolean) => void) | null = null;
  private renewedAt = 0;

  constructor(
    readonly telemetry: Telemetry,
    private readonly app: string,
    /** Negocio desde el que se entra, para nombrarlo en el correo y volver a él. */
    private readonly from?: string,
  ) {
    super();
    this.customer = this.stored();
    // Otra pestaña entró o salió: todas quedan igual.
    addEventListener("storage", (e) => {
      if (e.key !== KEY && e.key !== null) return;
      this.customer = this.stored();
      // Aceptó su cuenta en la pestaña del correo. Se cierra la hoja sin continuar:
      // si no, el mismo pedido podría salir de las dos pestañas.
      if (this.customer && this.signInReason !== null) this.finishSignIn(false);
      else this.emit();
    });
  }

  private stored() {
    const saved = read<Saved>(KEY);
    return saved && saved.expires > Date.now() ? saved : null;
  }

  /** Cliente HTTP con la cuenta del cliente, para lo que abarca toda la ruta. */
  networkClient(module = this.app) {
    return new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      getToken: () => this.customerToken(),
      onUnauthorized: () => {
        this.signOut();
        return false;
      },
      onRequest: (r) => this.telemetry.request(module, r),
    });
  }

  protected publicClient() {
    return new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      tenantId: this.from,
      onRequest: (r) => this.telemetry.request(this.app, r),
    });
  }

  protected customerToken() {
    if (!this.customer) return null;
    if (this.customer.expires <= Date.now()) {
      this.signOut();
      return null;
    }
    if (this.customer.expires - Date.now() < this.customer.expires_in * 1000 - RENEW_AFTER)
      void this.renew();
    return this.customer.access_token;
  }

  private async renew() {
    if (Date.now() - this.renewedAt < DAY / 24) return;
    this.renewedAt = Date.now();
    const token = this.customer!.access_token;
    const api = new ApiClient({ baseUrl: runtimeConfig().apiUrl, getToken: () => token });
    try {
      this.customer = save(await api.post("/api/auth/customer/refresh", undefined));
      this.emit();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) this.signOut();
    }
  }

  /** Abre el inicio de sesión si hace falta. Se cumple con true al entrar. */
  requireCustomer(reason: string): Promise<boolean> {
    if (this.customerToken()) return Promise.resolve(true);
    this.pending?.(false);
    this.signInReason = reason;
    this.emit();
    return new Promise((resolve) => {
      this.pending = resolve;
    });
  }

  closeSignIn() {
    this.finishSignIn(false);
  }

  /** Envía el correo de aceptación. La cuenta se crea al abrir su enlace. */
  register(input: { email: string; password: string }) {
    return this.publicClient().post("/api/auth/customer/register", input);
  }

  /** Envía un enlace para elegir otra contraseña. */
  recover(email: string) {
    return this.publicClient().post("/api/auth/customer/recover", { email });
  }

  async signIn(input: { email: string; password: string }) {
    this.customer = save(await this.publicClient().post("/api/auth/customer/login", input));
    this.finishSignIn(true);
  }

  readLink(token: string) {
    return this.publicClient().post("/api/auth/customer/link", { token });
  }

  async acceptLink(input: { token: string; password?: string; name?: string; phone?: string }) {
    this.customer = save(await this.publicClient().post("/api/auth/customer/accept", input));
    this.finishSignIn(true);
  }

  async googleClientId() {
    return (await this.publicClient().get("/api/public/google")).client_id;
  }

  async signInWithGoogle(input: { credential: string; name?: string; phone?: string }) {
    this.customer = save(await this.publicClient().post("/api/auth/customer/google", input));
    this.finishSignIn(true);
  }

  async updateProfile(name: string, phone: string) {
    this.customer = save(await this.networkClient().put("/api/auth/customer/me", { name, phone }));
    this.emit();
  }

  /** Borra la cuenta y quita sus datos de pedidos, reservas y premios. */
  async deleteAccount() {
    await this.networkClient().delete("/api/auth/customer/me");
    this.signOut();
  }

  signOut() {
    this.customer = null;
    write(KEY, null);
    this.emit();
  }

  private finishSignIn(signedIn: boolean) {
    this.signInReason = null;
    this.pending?.(signedIn);
    this.pending = null;
    this.emit();
  }
}
