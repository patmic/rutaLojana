-- Cupones que se reclaman, quién atendió cada pedido y qué tal fue el trato.

-- Cuántas personas pueden tener el cupón. NULL: todas las que quieran.
ALTER TABLE promos.promotions
  ADD COLUMN coupon_limit int CHECK (coupon_limit BETWEEN 1 AND 100000);

-- ---- Cupones ------------------------------------------------------------------------
--
-- Viven junto a los pedidos para que usar uno y descontarlo sea una sola operación. Si se usó
-- no se escribe: lo dice el pedido que lo lleva. Así, cancelar ese pedido lo devuelve.
CREATE TABLE orders.coupons (
  coupon_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  promotion_id  uuid NOT NULL,
  code          text NOT NULL CHECK (length(code) BETWEEN 3 AND 30),
  title         text NOT NULL,
  -- NULL: se lo dio el equipo a alguien que no usa la app.
  customer_id   uuid,
  customer_name text NOT NULL DEFAULT '',
  -- Quién del equipo lo dio. Vacío: lo reclamó la persona.
  given_by      text NOT NULL DEFAULT '',
  claimed_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  UNIQUE (tenant_id, coupon_id)
);
-- Uno por persona y promoción.
CREATE UNIQUE INDEX coupons_one_each ON orders.coupons (tenant_id, promotion_id, customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX coupons_customer_idx ON orders.coupons (customer_id) WHERE customer_id IS NOT NULL;

ALTER TABLE orders.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.coupons FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON orders.coupons
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
-- El cliente ve los suyos en toda la ruta.
CREATE POLICY customer_own ON orders.coupons FOR SELECT USING (customer_id = app.current_customer_id());
GRANT SELECT, INSERT, UPDATE ON orders.coupons TO svc_orders;

-- ---- Pedidos ------------------------------------------------------------------------

ALTER TABLE orders.orders
  -- El cupón que se descontó en este pedido. `coupon` es solo lo que escribió el cliente.
  ADD COLUMN coupon_id     uuid,
  ADD FOREIGN KEY (tenant_id, coupon_id) REFERENCES orders.coupons (tenant_id, coupon_id) ON DELETE SET NULL (coupon_id),
  -- Quién atendió: solo el nombre, como era ese día. Vacío si no se sabe.
  ADD COLUMN served_by     text NOT NULL DEFAULT '',
  ADD COLUMN cooked_by     text NOT NULL DEFAULT '',
  ADD COLUMN dispatched_by text NOT NULL DEFAULT '',
  -- El trato del personal, de 1 a 5. Hacia el negocio solo salen promedios.
  ADD COLUMN service_stars smallint CHECK (service_stars BETWEEN 1 AND 5);
CREATE INDEX orders_coupon_idx ON orders.orders (tenant_id, coupon_id) WHERE coupon_id IS NOT NULL;
CREATE INDEX orders_service_idx ON orders.orders (tenant_id) WHERE service_stars IS NOT NULL;

-- Anota quién hizo cada parte, sin que nadie tenga que llenarlo. `app.actor` es "Nombre (Perfil)".
CREATE FUNCTION orders.sign_work() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  who     text := coalesce(current_setting('app.actor', true), '');
  profile text := substring(who FROM ' \(([^()]*)\)$');
  name    text := trim(regexp_replace(who, ' \([^()]*\)$', ''));
  taken   boolean := NEW.status = 'confirmed' AND (TG_OP = 'INSERT' OR OLD.status = 'pending');
  handed  boolean := TG_OP = 'UPDATE' AND NEW.kitchen_status = 'delivered' AND OLD.kitchen_status <> 'delivered';
  charged boolean := TG_OP = 'UPDATE' AND NEW.status = 'paid' AND OLD.status <> 'paid';
BEGIN
  -- Un cliente y la agencia no llevan perfil. Sin nombre queda el correo, que no es para mostrar.
  IF profile IS NULL OR position('@' IN name) > 0 THEN
    name := '';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.kitchen_status = 'preparing' AND OLD.kitchen_status = 'queued' THEN
    NEW.cooked_by := name;
  ELSIF TG_OP = 'UPDATE' AND NEW.kitchen_status = 'queued' AND OLD.kitchen_status <> 'queued' THEN
    NEW.cooked_by := '';
  END IF;
  IF profile = 'Despachos' THEN
    IF NEW.dispatched_by = '' AND (taken OR handed OR charged) THEN
      NEW.dispatched_by := name;
    END IF;
  ELSIF profile <> 'Cocina' AND NEW.served_by = '' AND (taken OR handed) THEN
    NEW.served_by := name;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sign_work BEFORE INSERT OR UPDATE ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION orders.sign_work();

-- Los cupones y el trato también son de la persona: dejan de señalarla.
CREATE OR REPLACE FUNCTION orders.forget_customer(who uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$
  UPDATE orders.orders
     SET customer_id = NULL, customer_name = 'Cuenta eliminada', customer_phone = '', notes = '', invoice = NULL, service_stars = NULL
   WHERE customer_id = who;
  UPDATE orders.coupons SET customer_id = NULL, customer_name = '' WHERE customer_id = who;
$$;
