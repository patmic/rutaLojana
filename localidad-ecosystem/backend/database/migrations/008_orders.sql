-- Pedidos con pago en el local mediante el QR de cada negocio. Dueño: orders-service.
--
-- pending -> confirmed -> payment -> paid, o cancelled antes de pagar.
-- "payment" significa que el negocio activó el cobro: solo entonces el cliente ve el QR.

CREATE SCHEMA orders;

CREATE TABLE orders.payment_settings (
  tenant_id    app.tenant_id PRIMARY KEY REFERENCES tenancy.tenants ON DELETE CASCADE,
  qr_image     bytea NOT NULL CHECK (octet_length(qr_image) <= 1048576),
  qr_mime      text  NOT NULL CHECK (qr_mime IN ('image/png', 'image/jpeg')),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders.orders (
  order_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  -- Número corto y consecutivo por negocio, para llamarlo en el local.
  order_number   int  NOT NULL,
  customer_id    uuid NOT NULL,
  customer_name  text NOT NULL,
  customer_phone text NOT NULL,
  status         text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'payment', 'paid', 'cancelled')),
  total          numeric(10, 2) NOT NULL CHECK (total >= 0),
  currency       char(3) NOT NULL DEFAULT 'USD',
  notes          text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, order_number),
  UNIQUE (tenant_id, order_id)
);
CREATE INDEX orders_recent_idx   ON orders.orders (tenant_id, created_at DESC);
CREATE INDEX orders_customer_idx ON orders.orders (tenant_id, customer_id, created_at DESC);

-- Copia el nombre y el precio: un cambio en la carta no altera pedidos ya hechos.
CREATE TABLE orders.order_items (
  tenant_id  app.tenant_id NOT NULL,
  order_id   uuid NOT NULL,
  product_id uuid NOT NULL,
  name       text NOT NULL,
  unit_price numeric(10, 2) NOT NULL CHECK (unit_price >= 0),
  quantity   int  NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  PRIMARY KEY (order_id, product_id),
  FOREIGN KEY (tenant_id, order_id) REFERENCES orders.orders (tenant_id, order_id) ON DELETE CASCADE
);

CREATE TRIGGER touch BEFORE UPDATE ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON orders.payment_settings
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Ni un error del servicio puede saltarse un paso o revivir un pedido cerrado.
CREATE FUNCTION orders.guard_status() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND (OLD.status, NEW.status) NOT IN (
       ('pending', 'confirmed'), ('pending', 'cancelled'),
       ('confirmed', 'payment'), ('confirmed', 'cancelled'),
       ('payment', 'paid'), ('payment', 'confirmed'), ('payment', 'cancelled')) THEN
    RAISE EXCEPTION 'un pedido no puede pasar de % a %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_status BEFORE UPDATE ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION orders.guard_status();

CREATE FUNCTION orders.notify_change() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM pg_notify('orders_changed', json_build_object(
    'tenant_id', NEW.tenant_id, 'customer_id', NEW.customer_id)::text);
  RETURN NULL;
END $$;
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION orders.notify_change();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['payment_settings', 'orders', 'order_items'] LOOP
    EXECUTE format('ALTER TABLE orders.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE orders.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON orders.%I
                      USING (tenant_id = app.current_tenant_id())
                      WITH CHECK (tenant_id = app.current_tenant_id())', t);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA orders TO svc_orders;
GRANT SELECT, INSERT, UPDATE ON orders.payment_settings, orders.orders TO svc_orders;
GRANT SELECT, INSERT ON orders.order_items TO svc_orders;
