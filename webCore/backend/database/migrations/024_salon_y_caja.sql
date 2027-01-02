-- Lo que pasa entre que el cliente se sienta y se cierra la caja: puesto de recepción,
-- cuenta de la mesa, descuentos, factura, llamados y turnos de caja.

-- Recepción recibe, sienta y atiende reservas. No toma pedidos ni cobra.
ALTER TABLE tenancy.users
  DROP CONSTRAINT users_job_check,
  ADD CONSTRAINT users_job_check CHECK (job IN ('despacho', 'salon', 'recepcion', 'cocina'));

-- ---- Pedidos ------------------------------------------------------------------------

ALTER TABLE orders.orders
  -- "total" es lo que se cobra: la suma de los productos menos este descuento.
  ADD COLUMN discount        numeric(10, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  ADD COLUMN discount_reason text NOT NULL DEFAULT '' CHECK (length(discount_reason) <= 120),
  -- El cupón que trae el cliente. Lo aplica el equipo: cada promoción tiene sus condiciones.
  ADD COLUMN coupon          text CHECK (length(coupon) BETWEEN 3 AND 30),
  ADD COLUMN cancel_reason   text NOT NULL DEFAULT '' CHECK (length(cancel_reason) <= 200),
  -- {"id_number": "1100000000", "name": "…", "email": "…"}. NULL es consumidor final.
  ADD COLUMN invoice         jsonb CHECK (jsonb_typeof(invoice) = 'object'),
  -- El cliente llama desde su celular: 'waiter' o 'bill'. Vuelve a NULL al atenderlo.
  ADD COLUMN call            text CHECK (call IN ('waiter', 'bill')),
  ADD COLUMN called_at       timestamptz,
  ADD CONSTRAINT called_together CHECK ((call IS NULL) = (called_at IS NULL)),
  DROP CONSTRAINT orders_payment_method_check,
  ADD CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('qr', 'cash', 'card', 'transfer'));
CREATE INDEX orders_paid_idx ON orders.orders (tenant_id, paid_at) WHERE status = 'paid';

-- Corregir un pedido cambia cantidades o quita platos. Queda en la bitácora.
GRANT UPDATE (quantity), DELETE ON orders.order_items TO svc_orders;

ALTER TABLE orders.order_log
  -- Qué cambió, en palabras: "Quitó 1 × Humita".
  ADD COLUMN detail text NOT NULL DEFAULT '',
  DROP CONSTRAINT order_log_step_check,
  ADD CONSTRAINT order_log_step_check CHECK (step IN (
    'pending', 'confirmed', 'payment', 'qr_hidden', 'paid', 'cancelled',
    'queued', 'preparing', 'ready', 'delivered',
    'edited', 'discounted', 'moved', 'call_waiter', 'call_bill', 'attended'));

-- Un pedido cerrado ya no llama a nadie.
CREATE FUNCTION orders.end_call() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IN ('paid', 'cancelled') THEN
    NEW.call := NULL;
    NEW.called_at := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER end_call BEFORE UPDATE ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION orders.end_call();

-- Lo cobrado y lo cancelado no se reescribe: ni cuánto, ni cómo se pagó, ni por qué. Los
-- datos de la persona sí se pueden borrar, y la factura se puede pedir al final.
CREATE FUNCTION orders.guard_closed() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status IN ('paid', 'cancelled')
     AND (NEW.status, NEW.payment_method, NEW.total, NEW.discount, NEW.discount_reason, NEW.cancel_reason, NEW.paid_at)
         IS DISTINCT FROM
         (OLD.status, OLD.payment_method, OLD.total, OLD.discount, OLD.discount_reason, OLD.cancel_reason, OLD.paid_at) THEN
    RAISE EXCEPTION 'un pedido cerrado no se cambia' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_closed BEFORE UPDATE ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION orders.guard_closed();

-- Cobrar y cerrar la caja no se cruzan. Los cobros comparten el turno de este candado y
-- cerrar lo pide entero: así cada cobro queda antes o después del cierre, nunca en medio.
CREATE FUNCTION orders.cash_lock(tenant text, whole boolean) RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF whole THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('cash:' || tenant, 0));
  ELSE
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('cash:' || tenant, 0));
  END IF;
END $$;

-- Corre después de guard_status, que pone la hora en que empezó la transacción. Si esperó a
-- que cerraran la caja, el cobro es de después del cierre.
CREATE FUNCTION orders.stamp_payment() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'paid' AND OLD.status <> 'paid' THEN
    PERFORM orders.cash_lock(NEW.tenant_id, false);
    NEW.paid_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stamp_payment BEFORE UPDATE ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION orders.stamp_payment();

-- La bitácora anota también el motivo de una cancelación y los llamados.
CREATE OR REPLACE FUNCTION orders.log_step() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE who text := nullif(current_setting('app.actor', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO orders.order_log (tenant_id, order_id, step, actor) VALUES (NEW.tenant_id, NEW.order_id, NEW.status, who);
    RETURN NULL;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO orders.order_log (tenant_id, order_id, step, actor, detail)
    VALUES (NEW.tenant_id, NEW.order_id,
            CASE WHEN OLD.status = 'payment' AND NEW.status = 'confirmed' THEN 'qr_hidden' ELSE NEW.status END, who,
            CASE WHEN NEW.status = 'cancelled' THEN NEW.cancel_reason ELSE '' END);
  END IF;
  IF NEW.kitchen_status IS DISTINCT FROM OLD.kitchen_status THEN
    INSERT INTO orders.order_log (tenant_id, order_id, step, actor) VALUES (NEW.tenant_id, NEW.order_id, NEW.kitchen_status, who);
  END IF;
  IF NEW.call IS NOT NULL AND NEW.call IS DISTINCT FROM OLD.call THEN
    INSERT INTO orders.order_log (tenant_id, order_id, step, actor) VALUES (NEW.tenant_id, NEW.order_id, 'call_' || NEW.call, who);
  ELSIF NEW.call IS NULL AND OLD.call IS NOT NULL AND NEW.status NOT IN ('paid', 'cancelled') THEN
    INSERT INTO orders.order_log (tenant_id, order_id, step, actor) VALUES (NEW.tenant_id, NEW.order_id, 'attended', who);
  END IF;
  RETURN NULL;
END $$;

-- Los datos de la factura también son de la persona: se van con su cuenta.
CREATE OR REPLACE FUNCTION orders.forget_customer(who uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$
  UPDATE orders.orders
     SET customer_id = NULL, customer_name = 'Cuenta eliminada', customer_phone = '', notes = '', invoice = NULL
   WHERE customer_id = who;
$$;

-- ---- Opiniones ----------------------------------------------------------------------

-- Lo lee solo el negocio, sin el nombre de quien lo escribió.
ALTER TABLE orders.ratings
  ADD COLUMN comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 500);

-- ---- Caja ---------------------------------------------------------------------------

-- Un turno de caja: con cuánto se abre, qué entra y sale aparte de las ventas, y cuánto
-- se contó al cerrar. Lo vendido no se copia: se calcula de los pedidos cobrados.
CREATE TABLE orders.cash_shifts (
  shift_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  location_id   uuid,
  location_name text NOT NULL DEFAULT '',
  opening       numeric(10, 2) NOT NULL CHECK (opening >= 0),
  opened_by     text NOT NULL DEFAULT '',
  opened_at     timestamptz NOT NULL DEFAULT now(),
  -- Lo que debía haber en efectivo al cerrar. Queda escrito para que no cambie después.
  expected      numeric(10, 2),
  counted       numeric(10, 2) CHECK (counted >= 0),
  note          text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  closed_by     text NOT NULL DEFAULT '',
  closed_at     timestamptz,
  CHECK ((closed_at IS NULL) = (counted IS NULL) AND (closed_at IS NULL) = (expected IS NULL)),
  UNIQUE (tenant_id, shift_id),
  FOREIGN KEY (tenant_id, location_id) REFERENCES tenancy.locations (tenant_id, location_id)
    ON DELETE SET NULL (location_id)
);
-- Una sola caja abierta por local.
CREATE UNIQUE INDEX cash_shifts_open_idx ON orders.cash_shifts (tenant_id, location_id) NULLS NOT DISTINCT
  WHERE closed_at IS NULL;
CREATE INDEX cash_shifts_recent_idx ON orders.cash_shifts (tenant_id, opened_at DESC);
CREATE TRIGGER stamp_place BEFORE INSERT ON orders.cash_shifts
  FOR EACH ROW EXECUTE FUNCTION app.stamp_place();

CREATE FUNCTION orders.guard_shift() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.closed_at IS NOT NULL AND NEW.location_id IS NOT DISTINCT FROM OLD.location_id THEN
    RAISE EXCEPTION 'una caja cerrada no se cambia' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_shift BEFORE UPDATE ON orders.cash_shifts
  FOR EACH ROW EXECUTE FUNCTION orders.guard_shift();

-- Efectivo que entra o sale sin ser una venta: "hielo", "cambio en monedas".
CREATE TABLE orders.cash_movements (
  movement_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   app.tenant_id NOT NULL,
  shift_id    uuid NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('in', 'out')),
  amount      numeric(10, 2) NOT NULL CHECK (amount > 0),
  reason      text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 120),
  actor       text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, shift_id) REFERENCES orders.cash_shifts (tenant_id, shift_id) ON DELETE CASCADE
);
CREATE INDEX cash_movements_shift_idx ON orders.cash_movements (tenant_id, shift_id, movement_id);

CREATE FUNCTION orders.guard_movement() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM orders.cash_shifts
              WHERE tenant_id = NEW.tenant_id AND shift_id = NEW.shift_id AND closed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'esa caja ya está cerrada' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_movement BEFORE INSERT ON orders.cash_movements
  FOR EACH ROW EXECUTE FUNCTION orders.guard_movement();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cash_shifts', 'cash_movements'] LOOP
    EXECUTE format('ALTER TABLE orders.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE orders.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON orders.%I
                      USING (tenant_id = app.current_tenant_id())
                      WITH CHECK (tenant_id = app.current_tenant_id())', t);
  END LOOP;
END $$;

-- Un movimiento anotado no se corrige ni se borra: se anota el contrario.
GRANT SELECT, INSERT, UPDATE ON orders.cash_shifts TO svc_orders;
GRANT SELECT, INSERT ON orders.cash_movements TO svc_orders;
