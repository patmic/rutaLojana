import {
  ApiClient,
  runtimeConfig,
  type ModuleKey,
  type Product,
  type Session,
  type Site,
} from "@localidad/api-sdk";
import type { Telemetry } from "@localidad/telemetry-sdk";

export interface CartLine {
  product_id: string;
  name: string;
  price: number;
  currency: string;
  quantity: number;
}

/** Lo que recibe cada microfrontend, lo cargue el shell o corra por su cuenta. */
export interface MfeProps {
  session: SiteSession;
}

type SavedSession = Session & { expires: number; renewed?: number };

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Modo privado o sin espacio: la sesión dura lo que dure la página.
  }
}

/**
 * Estado que comparten el shell y los microfrontends de un negocio: tema,
 * módulos, cuenta del cliente y pedido en curso.
 *
 * Quien mira usa un token de visitante; al iniciar sesión se cambia por el del
 * cliente. La sesión se guarda por dominio, así que en cada negocio con dominio
 * propio se entra una vez.
 */
export class SiteSession {
  customer: Session | null;
  cart: CartLine[];
  signInReason: string | null = null;

  private visitor: { token: string; expires: number } | null = null;
  private visitorRequest: Promise<string> | null = null;
  private pending: ((signedIn: boolean) => void) | null = null;
  private readonly listeners = new Set<() => void>();
  private version = 0;
  private readonly keys: { customer: string; cart: string };

  private constructor(
    readonly site: Site,
    readonly telemetry: Telemetry,
  ) {
    this.keys = { customer: `rl:cliente:${site.tenant_id}`, cart: `rl:pedido:${site.tenant_id}` };
    const saved = read<SavedSession>(this.keys.customer);
    this.customer = saved && saved.expires > Date.now() ? saved : null;
    this.cart = read<CartLine[]>(this.keys.cart) ?? [];
    if (saved && this.customer && Date.now() - (saved.renewed ?? 0) > 864e5) void this.renew();
  }

  static async open(tenantId: string, telemetry: Telemetry) {
    const api = new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      tenantId,
      onRequest: (r) => telemetry.request("shell-host", r),
    });
    return new SiteSession(await api.get("/api/public/site"), telemetry);
  }

  get tenantId() {
    return this.site.tenant_id;
  }

  has(module: ModuleKey) {
    return this.site.modules.some((m) => m.key === module);
  }

  /** Cliente HTTP que se identifica como ese módulo en el monitoreo. */
  client(module: string) {
    return new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      tenantId: this.tenantId,
      getToken: () => this.customer?.access_token ?? this.visitorToken(),
      onUnauthorized: () => {
        if (this.customer) this.signOut();
        this.visitor = null;
        return true;
      },
      onRequest: (r) => this.telemetry.request(module, r),
    });
  }

  private publicClient() {
    return new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      tenantId: this.tenantId,
      onRequest: (r) => this.telemetry.request("shell-host", r),
    });
  }

  private async visitorToken() {
    if (this.visitor && this.visitor.expires > Date.now()) return this.visitor.token;
    // Varios módulos arrancan a la vez: comparten una sola petición.
    this.visitorRequest ??= this.publicClient()
      .post("/api/auth/visitor", undefined)
      .then((s) => {
        this.visitor = { token: s.access_token, expires: Date.now() + (s.expires_in - 60) * 1000 };
        return s.access_token;
      })
      .finally(() => {
        this.visitorRequest = null;
      });
    return this.visitorRequest;
  }

  // ---- Cuenta del cliente ------------------------------------------------------

  /** Abre el inicio de sesión si hace falta. Se cumple con true al entrar. */
  requireCustomer(reason: string): Promise<boolean> {
    if (this.customer) return Promise.resolve(true);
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

  sendCode(email: string) {
    return this.publicClient().post("/api/auth/customer/code", { email });
  }

  async verifyCode(input: { email: string; code: string; name?: string; phone?: string }) {
    const s = await this.publicClient().post("/api/auth/customer/verify", input);
    this.saveCustomer(s);
    this.finishSignIn(true);
  }

  /** Una vez al día alarga la sesión, para no volver a pedir el código. */
  private async renew() {
    const current = this.customer;
    try {
      const s = await this.client("shell-host").post("/api/auth/customer/renew", undefined);
      if (this.customer !== current) return; // cerró sesión mientras tanto
      this.saveCustomer(s);
      this.emit();
    } catch {
      // Sin conexión sigue valiendo la sesión guardada; se intenta en la próxima visita.
    }
  }

  private saveCustomer(s: Session) {
    this.customer = s;
    const now = Date.now();
    const saved: SavedSession = { ...s, expires: now + (s.expires_in - 60) * 1000, renewed: now };
    write(this.keys.customer, saved);
  }

  signOut() {
    this.customer = null;
    write(this.keys.customer, null);
    this.emit();
  }

  private finishSignIn(signedIn: boolean) {
    this.signInReason = null;
    this.pending?.(signedIn);
    this.pending = null;
    this.emit();
  }

  // ---- Pedido en curso -----------------------------------------------------------

  setQuantity(p: Pick<Product, "product_id" | "name" | "price" | "currency">, quantity: number) {
    const line: CartLine = {
      product_id: p.product_id,
      name: p.name,
      price: p.price,
      currency: p.currency,
      quantity,
    };
    const exists = this.cart.some((l) => l.product_id === p.product_id);
    const next = exists
      ? this.cart.map((l) => (l.product_id === p.product_id ? line : l))
      : [...this.cart, line];
    this.saveCart(next.filter((l) => l.quantity > 0));
  }

  clearCart() {
    this.saveCart([]);
  }

  private saveCart(cart: CartLine[]) {
    this.cart = cart;
    write(this.keys.cart, cart.length ? cart : null);
    this.emit();
  }

  // ---- Suscripción (useSession) ----------------------------------------------------

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getVersion = () => this.version;

  private emit() {
    this.version++;
    for (const l of this.listeners) l();
  }
}
