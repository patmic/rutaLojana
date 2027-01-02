-- El turno del equipo: varios puestos por persona, sesión que aguanta entre turnos, y
-- envíos que se pueden repetir sin duplicarse cuando se corta el internet.

-- `job` sigue siendo el puesto principal: con el que abre el panel y firma en la bitácora.
-- `other_jobs` son los demás que cubre; sus permisos se suman.
ALTER TABLE tenancy.users
  ADD COLUMN other_jobs text[] NOT NULL DEFAULT '{}'
    CHECK (other_jobs <@ ARRAY['despacho', 'salon', 'recepcion', 'cocina'] AND cardinality(other_jobs) <= 3),
  ADD CONSTRAINT other_jobs_only_staff CHECK (other_jobs = '{}' OR (role = 'tenant_staff' AND NOT job = ANY (other_jobs))),
  -- Las sesiones abiertas antes de esto ya no se renuevan: la gerencia le cambió la contraseña.
  ADD COLUMN sessions_since timestamptz;

-- Quien envía pone una clave a cada pedido. Si no supo si llegó y lo repite, recibe el
-- mismo pedido y no otro.
ALTER TABLE orders.orders
  ADD COLUMN request_key uuid;
CREATE UNIQUE INDEX orders_request_key ON orders.orders (tenant_id, request_key) WHERE request_key IS NOT NULL;
ALTER TABLE orders.cash_movements
  ADD COLUMN request_key uuid;
CREATE UNIQUE INDEX cash_movements_request_key ON orders.cash_movements (tenant_id, request_key) WHERE request_key IS NOT NULL;
ALTER TABLE reservations.reservations
  ADD COLUMN request_key uuid;
CREATE UNIQUE INDEX reservations_request_key ON reservations.reservations (tenant_id, request_key) WHERE request_key IS NOT NULL;

-- Una cuenta pagada de varias formas: cuánto entró por cada una. Suma el total del pedido.
ALTER TABLE orders.orders
  DROP CONSTRAINT orders_payment_method_check,
  ADD CONSTRAINT orders_payment_method_check CHECK (payment_method IN ('qr', 'cash', 'card', 'transfer', 'mixed')),
  ADD COLUMN pay_split jsonb,
  ADD CONSTRAINT mixed_says_how CHECK ((payment_method IS NOT DISTINCT FROM 'mixed') = (pay_split IS NOT NULL));

-- "Era efectivo y puse tarjeta" se corrige mientras la caja de ese cobro siga abierta. Después
-- del cierre ya no: el dinero se contó con lo que decía.
CREATE OR REPLACE FUNCTION orders.guard_closed() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status NOT IN ('paid', 'cancelled') THEN
    RETURN NEW;
  END IF;
  IF (NEW.status, NEW.total, NEW.discount, NEW.discount_reason, NEW.cancel_reason, NEW.paid_at)
     IS DISTINCT FROM
     (OLD.status, OLD.total, OLD.discount, OLD.discount_reason, OLD.cancel_reason, OLD.paid_at) THEN
    RAISE EXCEPTION 'un pedido cerrado no se cambia' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.payment_method, NEW.pay_split) IS DISTINCT FROM (OLD.payment_method, OLD.pay_split) THEN
    PERFORM orders.cash_lock(OLD.tenant_id, false);
    IF OLD.status <> 'paid' OR coalesce(current_setting('app.fix_payment', true), '') <> 'on'
       OR EXISTS (SELECT 1 FROM orders.cash_shifts s WHERE s.tenant_id = OLD.tenant_id
                   AND s.location_id IS NOT DISTINCT FROM OLD.location_id
                   AND s.closed_at IS NOT NULL AND OLD.paid_at BETWEEN s.opened_at AND s.closed_at) THEN
      RAISE EXCEPTION 'un pedido cerrado no se cambia' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
ALTER TABLE orders.order_log
  DROP CONSTRAINT order_log_step_check,
  ADD CONSTRAINT order_log_step_check CHECK (step IN (
    'pending', 'confirmed', 'payment', 'qr_hidden', 'paid', 'cancelled',
    'queued', 'preparing', 'ready', 'delivered',
    'edited', 'discounted', 'moved', 'payment_fixed', 'call_waiter', 'call_bill', 'attended'));
