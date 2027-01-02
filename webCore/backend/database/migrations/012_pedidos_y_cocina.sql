-- Servirse o retirar, mesa, opciones por plato y tablero de cocina.
-- Dueño: orders-service.
--
-- El cobro y la cocina son dos caminos separados: en un local se puede pagar
-- antes o después de comer. "status" sigue siendo el del cobro.

CREATE TABLE orders.settings (
  tenant_id    app.tenant_id PRIMARY KEY REFERENCES tenancy.tenants ON DELETE CASCADE,
  dine_in      boolean NOT NULL DEFAULT true,
  pickup       boolean NOT NULL DEFAULT true,
  prep_minutes int NOT NULL DEFAULT 20 CHECK (prep_minutes BETWEEN 1 AND 240),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER touch BEFORE UPDATE ON orders.settings
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE orders.orders
  -- NULL cuando lo anota el equipo para alguien sin cuenta.
  ALTER COLUMN customer_id DROP NOT NULL,
  ADD COLUMN mode           text NOT NULL DEFAULT 'pickup' CHECK (mode IN ('dine_in', 'pickup')),
  ADD COLUMN table_label    text CHECK (length(table_label) BETWEEN 1 AND 20),
  ADD COLUMN kitchen_status text NOT NULL DEFAULT 'queued'
    CHECK (kitchen_status IN ('queued', 'preparing', 'ready', 'delivered')),
  ADD COLUMN payment_method text CHECK (payment_method IN ('qr', 'cash', 'card')),
  ADD COLUMN confirmed_at   timestamptz,
  -- Hora aproximada que ve el cliente desde que el negocio confirma.
  ADD COLUMN ready_by       timestamptz,
  ADD COLUMN ready_at       timestamptz,
  ADD COLUMN paid_at        timestamptz,
  ADD CONSTRAINT table_only_dine_in CHECK (table_label IS NULL OR mode = 'dine_in');
UPDATE orders.orders SET kitchen_status = 'delivered', paid_at = updated_at WHERE status = 'paid';
CREATE INDEX orders_kitchen_idx ON orders.orders (tenant_id, confirmed_at)
  WHERE kitchen_status <> 'delivered' AND status IN ('confirmed', 'payment', 'paid');

-- El mismo plato puede ir dos veces con opciones distintas.
ALTER TABLE orders.order_items
  DROP CONSTRAINT order_items_pkey,
  ADD COLUMN item_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- [{"group": "Término", "choice": "Tres cuartos", "price": 0}]
  ADD COLUMN options jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(options) = 'array'),
  ADD COLUMN note    text  NOT NULL DEFAULT '';
CREATE INDEX order_items_order_idx ON orders.order_items (order_id);

-- Se agrega confirmed -> paid para el pago en efectivo, que no muestra QR. La
-- cocina solo se mueve con el pedido confirmado, y de un paso en un paso.
CREATE OR REPLACE FUNCTION orders.guard_status() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF (OLD.status, NEW.status) NOT IN (
         ('pending', 'confirmed'), ('pending', 'cancelled'),
         ('confirmed', 'payment'), ('confirmed', 'paid'), ('confirmed', 'cancelled'),
         ('payment', 'paid'), ('payment', 'confirmed'), ('payment', 'cancelled')) THEN
      RAISE EXCEPTION 'un pedido no puede pasar de % a %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.status = 'pending' AND NEW.status = 'confirmed' THEN
      NEW.confirmed_at := now();
    ELSIF NEW.status = 'paid' THEN
      NEW.paid_at := now();
      IF NEW.payment_method IS NULL THEN
        RAISE EXCEPTION 'falta la forma de pago' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;
  IF NEW.kitchen_status IS DISTINCT FROM OLD.kitchen_status THEN
    IF NEW.status NOT IN ('confirmed', 'payment', 'paid')
       OR (OLD.kitchen_status, NEW.kitchen_status) NOT IN (
         ('queued', 'preparing'), ('preparing', 'ready'), ('ready', 'delivered'),
         ('preparing', 'queued'), ('ready', 'preparing'), ('delivered', 'ready')) THEN
      RAISE EXCEPTION 'la cocina no puede pasar de % a %', OLD.kitchen_status, NEW.kitchen_status USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.kitchen_status = 'ready' AND OLD.kitchen_status = 'preparing' THEN
      NEW.ready_at := now();
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- El aviso lleva también el estado: Premios lo usa para sumar sellos al pagar.
CREATE OR REPLACE FUNCTION orders.notify_change() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM pg_notify('orders_changed', json_build_object(
    'tenant_id', NEW.tenant_id, 'customer_id', NEW.customer_id, 'status', NEW.status)::text);
  RETURN NULL;
END $$;

ALTER TABLE orders.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON orders.settings
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

-- El cliente ve sus pedidos de toda la ruta.
CREATE POLICY customer_read ON orders.orders FOR SELECT
  USING (customer_id = app.current_customer_id());
CREATE POLICY customer_read ON orders.order_items FOR SELECT
  USING (EXISTS (SELECT 1 FROM orders.orders o
                  WHERE o.order_id = order_items.order_id AND o.customer_id = app.current_customer_id()));

-- Al borrar su cuenta, el negocio conserva la venta sin los datos de la persona.
-- Corre con los permisos del dueño porque cruza todos los negocios.
CREATE FUNCTION orders.forget_customer(who uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$
  UPDATE orders.orders
     SET customer_id = NULL, customer_name = 'Cuenta eliminada', customer_phone = '', notes = ''
   WHERE customer_id = who;
$$;
REVOKE ALL ON FUNCTION orders.forget_customer FROM PUBLIC;
GRANT EXECUTE ON FUNCTION orders.forget_customer TO svc_orders;

GRANT SELECT, INSERT, UPDATE ON orders.settings TO svc_orders;
