import { money, openState, type ApiClient, type OrderMode } from "@localidad/api-sdk";
import {
  Button,
  buttonClass,
  ChoiceGroup,
  cx,
  Notice,
  Sheet,
  Stepper,
  TextArea,
  TextField,
  toast,
  useAction,
  useAsync,
} from "@localidad/design-system";
import {
  atPlace,
  isUpcoming,
  longDate,
  missingAt,
  people,
  savedCoupon,
  savedInvoice,
  saveCoupon,
  saveInvoice,
  time,
  cut,
  pendingSend,
  wasCut,
  type CartLine,
  type SiteSession,
  newKey,
} from "@localidad/site-kit";
import {
  Armchair,
  CalendarDays,
  Check,
  ChevronRight,
  Map as MapIcon,
  MapPin,
  Plus,
  ShoppingBag,
  Store,
  Utensils,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Extras, invoiceProblem } from "./Extras";
import { TableSheet, useTables } from "./TableSheet";

export function Cart({
  session,
  client,
  onSent,
}: {
  session: SiteSession;
  client: ApiClient;
  onSent: () => Promise<void>;
}) {
  const { cart, total, table, site, place, reservation, customer } = session;
  // La carta dice qué hay hoy en este local: se compara con lo que ya se eligió.
  const menu = useAsync(
    () => client.get("/api/catalog/menu", atPlace(session.location)),
    [client, session.location],
    true,
  );
  useEffect(() => {
    if (menu.data) session.fit(menu.data);
  }, [session, menu.data]);
  const out = menu.data ? missingAt(menu.data, cart) : [];
  const gone = new Set(out.map((l) => l.key));
  /** Servirse en el local: ya está sentado, o va a ir y reserva. */
  const [visit, setVisit] = useState<"here" | "later">();
  const [confirming, setConfirming] = useState(false);
  const mine = useAsync(
    () =>
      customer && session.has("reservations")
        ? client.get("/api/reservations/mine")
        : Promise.resolve([]),
    [client, customer?.access_token, reservation?.reservation_id],
  );
  const booked = (mine.data ?? [])
    .filter(isUpcoming)
    .sort((a, b) => a.reserved_for.localeCompare(b.reserved_for));
  const settings = useAsync(() => client.get("/api/orders/settings"), [client]);
  const [choice, setChoice] = useState<OrderMode>();
  const [typedTable, setTypedTable] = useState("");
  const [picking, setPicking] = useState(false);
  const [notes, setNotes] = useState("");
  const [coupon, setCoupon] = useState<string | null>(() => savedCoupon(site.tenant_id) || null);
  const [invoice, setInvoice] = useState(savedInvoice);
  const problem = invoiceProblem(invoice);
  const { busy, error, run, setError } = useAction();
  // El error era del pedido como estaba: al cambiarlo ya no aplica.
  const clear = out.length === 0;
  useEffect(() => setError(undefined), [clear, setError]);
  const root = useRef<HTMLDivElement>(null);
  const [guestName, setGuestName] = useState(session.guest?.name ?? "");

  const { dine_in = true, pickup = true, prep_minutes, guests } = settings.data ?? {};
  // Con el QR de la mesa ya se sabe: está sentado en el local.
  const mode: OrderMode | undefined =
    choice ??
    ((table || reservation) && dine_in
      ? "dine_in"
      : dine_in !== pickup
        ? dine_in
          ? "dine_in"
          : "pickup"
        : undefined);
  const tables = useTables(session, client);
  const reserved = tables.data?.reserved(table);
  const canBook = session.has("reservations");
  const when = !canBook || table ? "here" : reservation ? "later" : visit;
  const later = mode === "dine_in" && when === "later";
  const seat = table || typedTable.trim();
  // En la mesa basta el nombre. Para retirar o reservar hace falta saber a quién buscar.
  const asGuest = !customer && !!guests && mode === "dine_in" && when === "here" && !!seat;
  const ready =
    out.length === 0 &&
    !problem &&
    (mode === "pickup" || (mode === "dine_in" && (when === "here" || (later && !!reservation))));
  const pickTable = () => {
    void tables.reload();
    setPicking(true);
  };
  const setTable = (label: string | null) => {
    // Quien llegó por el QR y quita su mesa sigue sirviéndose en el local.
    setChoice("dine_in");
    session.chooseTable(label);
    setPicking(false);
  };
  const chooseMode = (next: OrderMode) => {
    setChoice(next);
    if (next === "pickup") session.useReservation(null);
  };
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!waiting || tables.data === undefined) return;
    setWaiting(false);
    if (tables.data && !seat) pickTable();
  }, [waiting, tables.data, seat]);
  const chooseVisit = (next: "here" | "later") => {
    setVisit(next);
    if (next === "here") {
      session.useReservation(null);
      if (table) return;
      if (tables.data) return pickTable();
      // Todavía no llegan las mesas, o se cortó al pedirlas: se abre apenas lleguen.
      setWaiting(true);
      if (tables.error) void tables.reload();
      return;
    }
    setWaiting(false);
    session.chooseTable(null);
    // Sin ninguna reserva todavía, se empieza de una vez.
    if (!reservation && booked.length === 0) session.ask("booking");
  };
  const state = openState(place.opening_hours);

  const review = () => {
    const app = session.appUrl("pedido");
    if (app) return location.assign(app);
    setConfirming(true);
  };
  const send = async () => {
    if (!mode) return;
    if (asGuest && !guestName.trim())
      return setError("Escribe tu nombre, para saber de quién es el pedido.");
    if (!asGuest && !(await session.requireCustomer("Entra para enviar tu pedido."))) return;
    // El pedido puede ir en una hoja encima de la página: se sube la suya.
    const top = root.current?.closest("[data-scroll]") ?? window;
    await run(async () => {
      if (asGuest && session.guest?.name !== guestName.trim())
        await session.enterAsGuest(guestName.trim());
      const body: Parameters<typeof client.post<"/api/orders">>[1] = {
        notes: notes.trim(),
        mode,
        table_label: mode === "dine_in" && !later ? seat || null : null,
        location_id: session.location,
        reservation_id: later ? reservation!.reservation_id : null,
        // Con menos de tres letras es un cupón a medio escribir.
        coupon: coupon && coupon.length >= 3 ? coupon : null,
        invoice: invoice && {
          id_number: invoice.id_number,
          name: invoice.name.trim(),
          email: invoice.email.trim(),
        },
        items: session.cart.map(({ product_id, quantity, options, note }) => ({
          product_id,
          quantity,
          options: options.map(({ group, choice }) => ({ group, choice })),
          note,
        })),
      };
      const written = JSON.stringify(body);
      const lost = pendingSend.read(site.tenant_id);
      // Un envío anterior se quedó sin respuesta y ahora el pedido es otro: primero se mira si
      // aquel llegó, o la mesa recibiría los dos.
      if (lost && lost.body !== written) {
        const before = (await client.get("/api/orders/mine")).find(
          (o) => o.request_key === lost.key,
        );
        pendingSend.save(site.tenant_id, null);
        if (before) {
          session.takeSent(before.items);
          await onSent();
          throw Object.assign(
            new Error(
              `Tu pedido ${before.order_number} sí había llegado. Aquí quedó solo lo nuevo: envíalo si lo quieres.`,
            ),
            { name: "ApiError" },
          );
        }
      }
      const key = lost?.body === written ? lost.key : newKey();
      pendingSend.save(site.tenant_id, { key, body: written });
      const order = await client
        .post("/api/orders", { ...body, request_key: key })
        .catch((e: unknown) => {
          if (!wasCut(e)) pendingSend.save(site.tenant_id, null);
          throw cut(e);
        });
      pendingSend.save(site.tenant_id, null);
      setConfirming(false);
      saveInvoice(order.invoice);
      saveCoupon(site.tenant_id, null);
      session.clearCart();
      setNotes("");
      toast(`Pedido ${order.order_number} enviado`);
      await onSent();
      top.scrollTo({ top: 0, behavior: "smooth" });
    });
    // Si lo rechazaron porque algo se acabó, la carta de ahora dice qué.
    void menu.reload();
  };
  const how =
    mode === "pickup"
      ? "Pasas a retirarlo"
      : later && reservation
        ? `Te servimos el ${longDate(reservation.reserved_for)} a las ${time(reservation.reserved_for)}${reservation.table_label ? `, en ${reservation.table_label}` : ""}`
        : seat
          ? `Te servimos ahora en ${seat}`
          : "Te servimos ahora en el local";

  return (
    <div ref={root} className="grid grid-cols-1 gap-6">
      <ul className="divide-y divide-line border-y border-line">
        {cart.map((l) => (
          <Line
            key={l.key}
            line={l}
            out={
              gone.has(l.key) ? (session.manyPlaces ? `No hay en ${place.name}` : "Se acabó") : ""
            }
            onChange={(n) => session.setLine(l.key, n)}
          />
        ))}
        {/* En computadora la carta está al lado. */}
        <li className="py-3 lg:hidden">
          <a href="#carta" className={buttonClass("secondary", "md", "w-full")}>
            <Plus aria-hidden="true" className="size-5" /> Agregar más
          </a>
        </li>
      </ul>

      {out.length > 0 && (
        <div role="alert" className="grid gap-3 rounded-card border-2 border-primary p-4">
          <p className="text-lg font-bold leading-snug">
            {session.manyPlaces ? `En ${place.name} no hay` : "Ya no hay"}{" "}
            {[...new Set(out.map((l) => l.name))].join(", ")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => out.forEach((l) => session.setLine(l.key, 0))}>
              {out.length === 1 ? "Quitarlo" : "Quitar lo que no hay"}
            </Button>
            {session.manyPlaces && (
              <Button variant="secondary" onClick={() => session.ask("place")}>
                Cambiar de local
              </Button>
            )}
          </div>
        </div>
      )}

      {session.manyPlaces && (
        <InfoRow
          icon={<Store aria-hidden="true" className="size-6 shrink-0 text-primary" />}
          title={`Pides en ${place.name}`}
          text={place.address}
          action="Cambiar"
          onClick={() => session.ask("place")}
        />
      )}

      {(dine_in || pickup) && (
        <div>
          <h3 className="mb-2 text-lg font-bold">¿Cómo lo quieres?</h3>
          <ChoiceGroup<OrderMode>
            label="Cómo quieres tu pedido"
            columns={dine_in && pickup ? 2 : 1}
            value={mode}
            onChange={chooseMode}
            options={[
              ...(dine_in
                ? [
                    {
                      key: "dine_in" as const,
                      label: "Servirme aquí",
                      icon: <Utensils aria-hidden="true" className="size-6 shrink-0" />,
                    },
                  ]
                : []),
              ...(pickup
                ? [
                    {
                      key: "pickup" as const,
                      label: "Pasar a retirar",
                      icon: <ShoppingBag aria-hidden="true" className="size-6 shrink-0" />,
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}
      {mode === "dine_in" && canBook && !table && (
        <div>
          <h3 className="mb-2 text-lg font-bold">¿Ya estás en el local?</h3>
          <ChoiceGroup<"here" | "later">
            label="Ya estás en el local"
            columns={2}
            value={when}
            onChange={chooseVisit}
            options={[
              {
                key: "here",
                label: "Sí, ya estoy aquí",
                icon: <Armchair aria-hidden="true" className="size-6 shrink-0" />,
              },
              {
                key: "later",
                label: "No, quiero reservar",
                icon: <CalendarDays aria-hidden="true" className="size-6 shrink-0" />,
              },
            ]}
          />
        </div>
      )}
      {later && (
        <div className="grid gap-2.5">
          {(reservation && !booked.some((r) => r.reservation_id === reservation.reservation_id)
            ? [reservation, ...booked]
            : booked
          ).map((r) => {
            const on = r.reservation_id === reservation?.reservation_id;
            return (
              <InfoRow
                key={r.reservation_id}
                on={on}
                icon={
                  on ? (
                    <Check aria-hidden="true" className="size-6 shrink-0 text-primary" />
                  ) : (
                    <CalendarDays aria-hidden="true" className="size-6 shrink-0 text-muted" />
                  )
                }
                title={`${longDate(r.reserved_for)}, ${time(r.reserved_for)}`}
                text={[people(r.party_size), r.table_label, r.location_name]
                  .filter(Boolean)
                  .join(", ")}
                onClick={() => session.useReservation(r)}
              />
            );
          })}
          <Button
            variant={reservation || booked.length ? "secondary" : "primary"}
            onClick={() => session.ask("booking")}
          >
            {reservation || booked.length ? "Hacer otra reserva" : "Elegir día, hora y mesa"}
          </Button>
        </div>
      )}
      {mode === "dine_in" &&
        when === "here" &&
        (table ? (
          <div className="grid gap-3">
            <InfoRow
              icon={<Armchair aria-hidden="true" className="size-6 shrink-0 text-primary" />}
              title={table}
              text="Te servimos aquí"
              action="Cambiar"
              onClick={() => (tables.data ? pickTable() : setTable(null))}
            />
            {reserved && (
              <Notice tone="warn">
                {table} está reservada para este momento. Si la reserva no es tuya, elige otra.
              </Notice>
            )}
          </div>
        ) : tables.data ? (
          <InfoRow
            icon={<Armchair aria-hidden="true" className="size-6 shrink-0 text-primary" />}
            title="¿En qué mesa estás?"
            text="Elígela aquí. Si todavía no te sientas, pide igual."
            onClick={pickTable}
          />
        ) : tables.loading ? null : (
          <TextField
            label="Número de mesa"
            hint="Si todavía no te sientas, déjalo vacío."
            maxLength={20}
            value={typedTable}
            onChange={(e) => setTypedTable(e.target.value)}
          />
        ))}
      {tables.data && (
        <TableSheet
          session={session}
          open={picking}
          tables={tables.data}
          current={table}
          onClose={() => setPicking(false)}
          onPick={setTable}
        />
      )}
      <TextArea
        label="Nota para el negocio (opcional)"
        rows={2}
        maxLength={500}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <Extras
        coupon={coupon}
        onCoupon={(code) => {
          setCoupon(code);
          saveCoupon(site.tenant_id, code);
        }}
        invoice={invoice}
        onInvoice={setInvoice}
        name={customer?.name}
        email={customer?.email}
      />

      <div className="grid gap-3">
        <p className="flex items-baseline justify-between text-2xl font-bold">
          <span>Total</span>
          <span className="tabular-nums">{money(total, cart[0]?.currency)}</span>
        </p>
        {state && !state.open && !later && (
          <Notice tone="warn">Ahora está cerrado. {state.text}, y ahí verán tu pedido.</Notice>
        )}
        <Button disabled={!ready} className="min-h-16 text-lg" onClick={review}>
          {out.length > 0
            ? "Quita lo que no hay para seguir"
            : !mode
              ? "Elige cómo lo quieres"
              : problem
                ? problem
                : ready
                  ? "Enviar mi pedido"
                  : later
                    ? "Falta tu reserva"
                    : "Dinos si ya estás en el local"}
        </Button>
        <p className="text-center text-muted">
          Pagas en el local: efectivo, tarjeta, transferencia o QR.
          {prep_minutes && !later ? ` Suele estar listo en ${prep_minutes} minutos.` : ""}
        </p>
      </div>
      <Sheet
        open={confirming && out.length === 0}
        title="Confirma tu pedido"
        onClose={() => !busy && setConfirming(false)}
      >
        <div className="grid gap-4">
          <div className="grid gap-1 rounded-card bg-primary p-5 text-on-primary">
            <p>Lo pides en</p>
            <p className="font-heading text-[1.9rem] font-bold leading-[1.05]">
              {session.manyPlaces ? place.name : site.display_name}
            </p>
            {place.address && <p className="text-lg leading-snug">{place.address}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {session.manyPlaces && (
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirming(false);
                  session.ask("place");
                }}
              >
                <MapPin aria-hidden="true" className="size-5" /> Cambiar
              </Button>
            )}
            <Button
              variant="secondary"
              className={session.manyPlaces ? undefined : "col-span-2"}
              onClick={() => {
                setConfirming(false);
                session.ask("map");
              }}
            >
              <MapIcon aria-hidden="true" className="size-5" /> Ver en el mapa
            </Button>
          </div>
          <p className="text-lg first-letter:uppercase">{how}.</p>
          {(coupon || invoice) && (
            <p className="-mt-2 text-muted">
              {[
                coupon && `Cupón ${coupon}`,
                invoice && `Factura a ${invoice.name.trim()}, ${invoice.id_number}`,
              ]
                .filter(Boolean)
                .join(". ")}
              .
            </p>
          )}
          <p className="flex items-baseline justify-between border-t border-line pt-3 text-2xl font-bold">
            <span>{session.items === 1 ? "1 producto" : `${session.items} productos`}</span>
            <span className="tabular-nums">{money(total, cart[0]?.currency)}</span>
          </p>
          {asGuest && (
            <TextField
              label="¿A nombre de quién?"
              autoComplete="given-name"
              maxLength={60}
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void send()}
            />
          )}
          {error && <Notice tone="bad">{error}</Notice>}
          <Button busy={busy} className="min-h-16 text-lg" onClick={() => void send()}>
            Sí, enviar pedido
          </Button>
          {asGuest && (
            <Button
              variant="ghost"
              onClick={() => void session.requireCustomer("Con tu cuenta juntas premios.")}
            >
              Entrar con mi cuenta y juntar premios
            </Button>
          )}
        </div>
      </Sheet>
    </div>
  );
}

function Line({
  line: l,
  out,
  onChange,
}: {
  line: CartLine;
  /** Por qué no se puede pedir. Vacío si sí hay. */
  out: string;
  onChange: (n: number) => void;
}) {
  return (
    <li className="flex items-center justify-between gap-3 py-4">
      <div className="min-w-0">
        <p className={cx("text-lg font-bold leading-snug", out && "line-through")}>{l.name}</p>
        {l.options.length > 0 && (
          <p className="text-muted">{l.options.map((o) => o.choice).join(", ")}</p>
        )}
        {l.note && <p className="text-muted">“{l.note}”</p>}
        {out ? (
          <p className="font-semibold text-primary">{out}</p>
        ) : (
          <p className="tabular-nums">{money(l.price * l.quantity, l.currency)}</p>
        )}
      </div>
      <div className="shrink-0">
        <Stepper
          label={`Cantidad de ${l.name}`}
          value={l.quantity}
          min={0}
          max={99}
          onChange={onChange}
        />
      </div>
    </li>
  );
}

function InfoRow({
  icon,
  on,
  title,
  text,
  action,
  onClick,
}: {
  icon: ReactNode;
  /** Es la elegida. */
  on?: boolean;
  title: string;
  text: string;
  action?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cx(
        "flex min-h-16 w-full items-center gap-3 rounded-control border bg-surface px-4 py-3 text-left transition-transform duration-150 ease-ui active:scale-[0.98]",
        on ? "border-2 border-primary" : "border-line",
      )}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold leading-tight first-letter:uppercase">
          {title}
        </span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
      {action ? (
        <span className="shrink-0 font-semibold">{action}</span>
      ) : on === undefined ? (
        <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-muted" />
      ) : null}
    </button>
  );
}
