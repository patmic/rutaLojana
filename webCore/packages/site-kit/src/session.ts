import {
  ApiClient,
  ApiError,
  runtimeConfig,
  sendDemand,
  siteUrl,
  type ChosenOption,
  type DemandKind,
  type MenuCategory,
  type ModuleKey,
  type Product,
  type Reservation,
  type Site,
} from "@localidad/api-sdk";
import type { Telemetry } from "@localidad/telemetry-sdk";
import { Account } from "./account";
import { received } from "./handoff";
import { cartKey, findDish, localKey, placeKey, placesOf, type Place } from "./places";
import { read, write } from "./store";

export interface CartLine {
  /** Un mismo plato con otras opciones o nota es otra línea. */
  key: string;
  product_id: string;
  name: string;
  /** Precio de una unidad con sus opciones. El servidor vuelve a calcularlo. */
  price: number;
  currency: string;
  quantity: number;
  options: ChosenOption[];
  note: string;
}

/** Lo que recibe cada microfrontend, lo cargue el shell o corra por su cuenta. */
export interface MfeProps {
  session: SiteSession;
  /** Avisa que ya se sabe si hay algo que mostrar. */
  onReady?: () => void;
  /** Se reserva para un pedido: en vez de la confirmación, se avisa y se vuelve a él. */
  onReserved?: (r: Reservation) => void;
}

const lineKey = (id: string, options: ChosenOption[], note: string) =>
  [id, ...options.map((o) => `${o.group}:${o.choice}`).sort(), note].join("|");

/** Quien pide desde su mesa con solo el nombre. Vale en un negocio y por medio día. */
export interface Guest {
  access_token: string;
  name: string;
  expires: number;
}

const MAX_QUANTITY = 99;
const TABLE_HOURS = 3;

/**
 * Estado que comparten el shell y los microfrontends de un negocio: tema,
 * módulos, cuenta del cliente y pedido en curso.
 *
 * Quien mira usa un token de visitante; al iniciar sesión se cambia por el del
 * cliente, que es el mismo en toda la ruta.
 */
export class SiteSession extends Account {
  cart: CartLine[];
  private seat: Seat | null;

  /** Local que se mira y en el que se pide. null es el principal. */
  location: string | null;
  readonly places: Place[];
  /** Reserva a la que va el pedido, si es para servirse más tarde. */
  reservation: Reservation | null = null;
  /** Hoja abierta encima de la página: elegir local, verlos en el mapa o reservar. */
  asking: "place" | "map" | "booking" | null = null;

  /** Pidió en su mesa sin crear una cuenta. */
  guest: Guest | null;
  private claiming = false;

  /** El cliente pidió su código: la sección de premios lo abre y lo apaga. */
  codeAsked = false;

  private visitor: { token: string; expires: number } | null = null;
  private visitorRequest: Promise<string> | null = null;
  private readonly cartKey: string;

  private constructor(
    readonly site: Site,
    telemetry: Telemetry,
  ) {
    super(telemetry, "shell-host", site.tenant_id);
    this.cartKey = cartKey(site.tenant_id);
    this.places = placesOf(site);
    this.location = startingPlace(site.tenant_id, this.places);
    this.cart = receivedCart() ?? valid(read(this.cartKey));
    this.seat = scannedTable(site.tenant_id);
    const guest = read<Guest>(guestKey(site.tenant_id));
    this.guest = guest && guest.expires > Date.now() ? guest : null;
    this.subscribe(() => void this.claim());
    void this.claim();
    write(this.cartKey, this.cart.length ? this.cart : null);
  }

  static async open(tenantId: string, telemetry: Telemetry) {
    const api = new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      tenantId,
      onRequest: (r) => telemetry.request("shell-host", r),
    });
    return new SiteSession(received(tenantId) ?? (await api.get("/api/public/site")), telemetry);
  }

  get tenantId() {
    return this.site.tenant_id;
  }

  /**
   * Mesa del cliente: la del código QR que escaneó ("?mesa=5") o la que eligió. Se olvida a las
   * horas, también con la app abierta todo ese tiempo: mañana ya no está sentado ahí.
   */
  get table() {
    return this.seat && this.seat.until > Date.now() ? this.seat.label : null;
  }

  has(module: ModuleKey) {
    return this.site.modules.some((m) => m.key === module);
  }

  // ---- Pedir sin cuenta --------------------------------------------------------------

  /** Quien tiene pedidos que seguir: su cuenta o, si pidió con su nombre, el invitado. */
  get buyer(): { access_token: string; name: string } | null {
    return this.customer ?? this.guest;
  }

  /** Cambia cuando hay que volver a leer sus pedidos. */
  get buyerKey() {
    return [this.buyer?.access_token, this.customer && this.guest ? "por pasar" : ""].join(" ");
  }

  async enterAsGuest(name: string) {
    const s = await this.publicClient().post("/api/auth/guest", { name });
    this.saveGuest({
      access_token: s.access_token,
      name: s.name,
      expires: Date.now() + (s.expires_in - 60) * 1000,
    });
  }

  private saveGuest(guest: Guest | null) {
    this.guest = guest;
    write(guestKey(this.tenantId), guest);
    this.emit();
  }

  /** Al entrar con su cuenta, lo que pidió con su nombre pasa a ella. */
  private async claim() {
    if (!this.customer || !this.guest || this.claiming) return;
    this.claiming = true;
    try {
      await this.client("shell-host").post("/api/orders/mine/claim", {
        guest_token: this.guest.access_token,
      });
      this.saveGuest(null);
    } catch (e) {
      // Sin conexión se intenta en el siguiente cambio; si no lo aceptan, ya no hay nada que pasar.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) this.saveGuest(null);
    } finally {
      this.claiming = false;
    }
  }

  /** Cliente HTTP que se identifica como ese módulo en el monitoreo. */
  client(module: string) {
    // Al invitado solo lo conocen los pedidos; en lo demás es una visita.
    const orders = module === "mfe-orders" || module === "shell-host";
    return new ApiClient({
      baseUrl: runtimeConfig().apiUrl,
      tenantId: this.tenantId,
      getToken: () =>
        this.customerToken() ??
        (orders ? this.guest?.access_token : undefined) ??
        this.visitorToken(),
      onUnauthorized: () => {
        if (this.customer) this.signOut();
        else if (orders && this.guest) this.saveGuest(null);
        this.visitor = null;
        return true;
      },
      onRequest: (r) => this.telemetry.request(module, r),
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

  // ---- Página propia y app --------------------------------------------------------

  /**
   * En el dominio propio del negocio se mira la carta; pedir, reservar y ganar
   * premios pasa en la app, donde vive la cuenta. Null si ya estamos en ella.
   */
  appUrl(view = "") {
    const url = new URL(siteUrl(this.site), location.href);
    if (url.origin === location.origin) return null;
    if (this.cart.length) url.searchParams.set("pedido", encodeCart(this.cart));
    if (this.table) url.searchParams.set("mesa", this.table);
    if (this.manyPlaces) url.searchParams.set("local", placeKey(this.location));
    url.hash = view;
    return url.href;
  }

  /** Lo que se comparte con quien está en la misma mesa: abre la carta y ya sabe dónde está. */
  tableUrl(label: string) {
    const url = new URL(siteUrl(this.site), location.href);
    if (this.manyPlaces) url.searchParams.set("local", placeKey(this.location));
    url.searchParams.set("mesa", label);
    return url.href;
  }

  // ---- Locales --------------------------------------------------------------------

  get manyPlaces() {
    return this.places.length > 1;
  }

  get place() {
    return this.places.find((p) => p.id === this.location) ?? this.places[0]!;
  }

  /** La mesa y la reserva son de un local: al cambiarlo, se sueltan. */
  choosePlace(id: string | null) {
    if (id === this.location) return;
    this.location = id;
    write(localKey(this.tenantId), id);
    if (this.reservation?.location_id !== id) this.reservation = null;
    this.seat = saveTable(this.tenantId, null);
    this.emit();
  }

  ask(what: SiteSession["asking"]) {
    this.asking = what;
    this.emit();
  }

  /** El pedido se sirve en esa reserva, así que es en su local. */
  useReservation(r: Reservation | null) {
    this.reservation = r;
    if (r) this.choosePlace(r.location_id);
    this.emit();
  }

  // ---- Demanda --------------------------------------------------------------------

  demand(kind: DemandKind, key?: string) {
    sendDemand(kind, key, this.tenantId);
  }

  // ---- Pedido en curso -----------------------------------------------------------

  get items() {
    return this.cart.reduce((n, l) => n + l.quantity, 0);
  }

  get total() {
    return this.cart.reduce((n, l) => n + l.quantity * l.price, 0);
  }

  quantityOf(productId: string) {
    return this.cart.reduce((n, l) => n + (l.product_id === productId ? l.quantity : 0), 0);
  }

  add(
    product: Pick<Product, "product_id" | "name" | "price" | "currency">,
    { quantity = 1, options = [] as ChosenOption[], note = "" } = {},
  ) {
    if (product.price === null) return;
    const key = lineKey(product.product_id, options, note);
    const existing = this.cart.find((l) => l.key === key);
    this.demand("cart", product.name);
    if (existing) return this.setLine(key, existing.quantity + quantity);
    this.saveCart([
      ...this.cart,
      {
        key,
        product_id: product.product_id,
        name: product.name,
        price: product.price + options.reduce((n, o) => n + o.price, 0),
        currency: product.currency,
        quantity: Math.min(quantity, MAX_QUANTITY),
        options,
        note,
      },
    ]);
  }

  /**
   * Pone el pedido al día con el menú del local: el plato que ahí es otro producto, o que
   * cambió de precio. Lo que ese menú no tiene se queda como está, para avisarlo.
   */
  fit(menu: MenuCategory[]) {
    const cart = this.cart.map((l) => {
      const dish = findDish(menu, l);
      if (!dish) return l;
      const options = l.options.map((o) => ({
        ...o,
        price: dish.options
          .find((g) => g.name === o.group)!
          .choices.find((c) => c.name === o.choice)!.price,
      }));
      return {
        ...l,
        key: lineKey(dish.product_id, options, l.note),
        product_id: dish.product_id,
        name: dish.name,
        price: dish.price! + options.reduce((n, o) => n + o.price, 0),
        currency: dish.currency,
        options,
      };
    });
    if (JSON.stringify(cart) !== JSON.stringify(this.cart)) this.saveCart(cart);
  }

  setLine(key: string, quantity: number) {
    this.saveCart(
      this.cart
        .map((l) => (l.key === key ? { ...l, quantity: Math.min(quantity, MAX_QUANTITY) } : l))
        .filter((l) => l.quantity > 0),
    );
  }

  showCode() {
    this.codeAsked = true;
    this.emit();
  }

  /** Quita del pedido en curso lo que ya llegó al negocio en un envío que se quedó sin respuesta. */
  takeSent(items: Pick<CartLine, "product_id" | "quantity" | "options" | "note">[]) {
    const sent = new Map<string, number>();
    for (const i of items) {
      const key = lineKey(i.product_id, i.options, i.note.trim());
      sent.set(key, (sent.get(key) ?? 0) + i.quantity);
    }
    this.saveCart(
      this.cart
        .map((l) => ({
          ...l,
          quantity: l.quantity - (sent.get(lineKey(l.product_id, l.options, l.note.trim())) ?? 0),
        }))
        .filter((l) => l.quantity > 0),
    );
  }

  clearCart() {
    this.reservation = null;
    this.saveCart([]);
  }

  /** Se recuerda unas horas: el siguiente pedido va a la misma mesa. */
  chooseTable(label: string | null) {
    this.seat = saveTable(this.tenantId, label);
    this.emit();
  }

  private saveCart(cart: CartLine[]) {
    this.cart = cart;
    write(this.cartKey, cart.length ? cart : null);
    this.emit();
  }
}

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

/** Descarta líneas que no tienen la forma esperada: vienen del navegador o de un enlace. */
function valid(lines: unknown): CartLine[] {
  if (!Array.isArray(lines)) return [];
  return (lines as Partial<CartLine>[]).slice(0, 50).flatMap((l) => {
    const options = Array.isArray(l?.options) ? l.options : null;
    if (
      !options ||
      !isText(l.product_id, 64) ||
      !isText(l.name, 200) ||
      !isText(l.note, 200) ||
      typeof l.price !== "number" ||
      !Number.isInteger(l.quantity) ||
      l.quantity! < 1 ||
      l.quantity! > MAX_QUANTITY ||
      !options.every((o) => isText(o?.group, 80) && isText(o.choice, 80) && o.price >= 0)
    )
      return [];
    return [
      {
        key: lineKey(l.product_id, options, l.note),
        product_id: l.product_id,
        name: l.name,
        price: l.price,
        currency: isText(l.currency, 3) ? l.currency : "USD",
        quantity: l.quantity!,
        options,
        note: l.note,
      },
    ];
  });
}

const encodeCart = (cart: CartLine[]) => {
  const bytes = new TextEncoder().encode(JSON.stringify(cart.map(({ key: _, ...l }) => l)));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
};

/** Pedido que empezó en el dominio propio del negocio. Se lee una sola vez. */
function receivedCart(): CartLine[] | null {
  const url = new URL(location.href);
  const raw = url.searchParams.get("pedido");
  if (!raw) return null;
  url.searchParams.delete("pedido");
  history.replaceState(null, "", url);
  try {
    const text = atob(raw.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(text, (ch) => ch.charCodeAt(0));
    const cart = valid(JSON.parse(new TextDecoder().decode(bytes)));
    return cart.length ? cart : null;
  } catch {
    return null;
  }
}

/**
 * El del QR ("?local=…"), el último que eligió o el principal. Un QR de mesa sin local
 * es de antes de tener varios: es del principal.
 */
function startingPlace(tenantId: string, places: Place[]) {
  const params = new URLSearchParams(location.search);
  const scanned = params.get("local") ?? (params.has("mesa") ? placeKey(null) : null);
  const wanted = scanned ?? read<string>(localKey(tenantId));
  const found = places.find((p) => placeKey(p.id) === wanted)?.id ?? null;
  if (scanned) write(localKey(tenantId), found);
  return found;
}

const guestKey = (tenantId: string) => `rl:invitado:${tenantId}`;
const tableKey = (tenantId: string) => `rl:mesa:${tenantId}`;

interface Seat {
  label: string;
  until: number;
}

function saveTable(tenantId: string, label: string | null) {
  const seat: Seat | null = label ? { label, until: Date.now() + TABLE_HOURS * 3_600_000 } : null;
  write(tableKey(tenantId), seat, () => sessionStorage);
  return seat;
}

function scannedTable(tenantId: string) {
  const url = new URL(location.href);
  const label = url.searchParams.get("mesa")?.trim().slice(0, 20);
  if (label) {
    // Se lee una vez: recargar esta dirección otro día no lo vuelve a sentar.
    url.searchParams.delete("mesa");
    history.replaceState(history.state, "", url);
    return saveTable(tenantId, label);
  }
  return read<Seat>(tableKey(tenantId), () => sessionStorage);
}
