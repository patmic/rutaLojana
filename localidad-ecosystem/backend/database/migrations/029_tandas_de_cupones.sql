-- Cupones por producto, y tandas impresas: cada papel lleva un código que no se repite y puede
-- juntar ofertas de varios negocios.

ALTER TABLE promos.promotions
  -- A qué platos se aplica. Vacío: a toda la cuenta. Un mismo plato tiene un id en cada local.
  ADD COLUMN product_ids  uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(product_ids) <= 100),
  ADD COLUMN product_name text NOT NULL DEFAULT '' CHECK (length(product_name) <= 200),
  -- Vale para un solo plato de la cuenta, y no para todos los que pida.
  ADD COLUMN one_unit     boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT product_with_name CHECK ((product_ids = '{}') = (product_name = ''));

-- ---- Tandas ---------------------------------------------------------------------------

-- Una impresión. La hace la agencia, con uno o varios negocios, o un negocio para sí mismo.
CREATE TABLE orders.coupon_batches (
  batch_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- NULL: es de la agencia.
  tenant_id    app.tenant_id REFERENCES tenancy.tenants ON DELETE CASCADE,
  title        text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 80),
  ends_at      timestamptz NOT NULL,
  created_by   text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  -- Desde entonces los papeles que nadie guardó ya no valen.
  cancelled_at timestamptz
);

-- Lo que puso un negocio: "20 % en 100 tamales". No sale en su página: se consigue con el papel.
CREATE TABLE orders.coupon_offers (
  offer_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id       uuid NOT NULL REFERENCES orders.coupon_batches ON DELETE CASCADE,
  tenant_id      app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  position       int NOT NULL,
  title          text NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  kind           text NOT NULL CHECK (kind IN ('percentage', 'fixed_amount', 'two_for_one')),
  discount_value numeric(10, 2),
  product_ids    uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(product_ids) <= 100),
  product_name   text NOT NULL DEFAULT '' CHECK (length(product_name) <= 200),
  quantity       int NOT NULL CHECK (quantity BETWEEN 1 AND 1000),
  CHECK ((product_ids = '{}') = (product_name = '')),
  CHECK (CASE kind
           WHEN 'percentage'   THEN discount_value IS NOT NULL AND discount_value > 0 AND discount_value <= 100
           WHEN 'fixed_amount' THEN discount_value IS NOT NULL AND discount_value > 0
           -- Sin plato no se sabría qué sale gratis.
           ELSE discount_value IS NULL AND product_ids <> '{}'
         END)
);
CREATE INDEX coupon_offers_batch_idx ON orders.coupon_offers (batch_id, position);
CREATE INDEX coupon_offers_tenant_idx ON orders.coupon_offers (tenant_id);

-- Un papel.
CREATE TABLE orders.coupon_cards (
  card_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id   uuid NOT NULL REFERENCES orders.coupon_batches ON DELETE CASCADE,
  tenant_id  app.tenant_id REFERENCES tenancy.tenants ON DELETE CASCADE,
  number     int NOT NULL,
  -- Sin 0, 1, I, L ni O: se puede dictar y escribir.
  code       text NOT NULL UNIQUE CHECK (code ~ '^[2-9A-HJKMNP-Z]{10}$'),
  -- La cuenta que lo guardó. Si se borra queda en NULL, y claimed_at dice que ya se usó.
  claimed_by uuid,
  claimed_at timestamptz,
  UNIQUE (batch_id, number)
);

CREATE TABLE orders.card_offers (
  card_id   uuid NOT NULL REFERENCES orders.coupon_cards ON DELETE CASCADE,
  offer_id  uuid NOT NULL REFERENCES orders.coupon_offers ON DELETE CASCADE,
  tenant_id app.tenant_id NOT NULL,
  PRIMARY KEY (card_id, offer_id)
);
CREATE INDEX card_offers_offer_idx ON orders.card_offers (offer_id);

-- Un cupón viene de una promoción de la página o de un papel.
ALTER TABLE orders.coupons
  ALTER COLUMN promotion_id DROP NOT NULL,
  ADD COLUMN offer_id uuid REFERENCES orders.coupon_offers ON DELETE CASCADE,
  ADD COLUMN card_id  uuid REFERENCES orders.coupon_cards ON DELETE CASCADE,
  ADD CONSTRAINT one_source CHECK ((promotion_id IS NULL) = (offer_id IS NOT NULL) AND (offer_id IS NULL) = (card_id IS NULL));
CREATE UNIQUE INDEX coupons_offer_one_each ON orders.coupons (offer_id, customer_id) WHERE customer_id IS NOT NULL AND offer_id IS NOT NULL;
-- Cada oferta de un papel se gasta una vez, la use quien la use.
CREATE UNIQUE INDEX coupons_card_once ON orders.coupons (card_id, offer_id) WHERE card_id IS NOT NULL;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['coupon_batches', 'coupon_offers', 'coupon_cards', 'card_offers'] LOOP
    EXECUTE format('ALTER TABLE orders.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE orders.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON orders.%I
                      USING (tenant_id = app.current_tenant_id())
                      WITH CHECK (tenant_id = app.current_tenant_id())', t);
    -- La agencia arma tandas con varios negocios. Y guardar un papel toca a todos los suyos.
    EXECUTE format('CREATE POLICY superadmin_all ON orders.%I TO svc_orders
                      USING (app.is_superadmin()) WITH CHECK (app.is_superadmin())', t);
  END LOOP;
END $$;
CREATE POLICY superadmin_all ON orders.coupons TO svc_orders
  USING (app.is_superadmin()) WITH CHECK (app.is_superadmin());
CREATE POLICY superadmin_read ON orders.orders FOR SELECT TO svc_orders USING (app.is_superadmin());
-- Un negocio ve la tanda de la agencia donde participa, con sus ofertas y no las de los demás.
CREATE POLICY takes_part ON orders.coupon_batches FOR SELECT
  USING (EXISTS (SELECT 1 FROM orders.coupon_offers o WHERE o.batch_id = coupon_batches.batch_id AND o.tenant_id = app.current_tenant_id()));
-- De los papeles de la agencia, solo el que le muestran. No puede listarlos.
CREATE POLICY shown_read ON orders.coupon_cards FOR SELECT
  USING (app.current_tenant_id() IS NOT NULL AND code = nullif(current_setting('app.card_code', true), ''));

GRANT SELECT, INSERT, UPDATE ON orders.coupon_batches, orders.coupon_cards TO svc_orders;
GRANT SELECT, INSERT ON orders.coupon_offers, orders.card_offers TO svc_orders;

CREATE OR REPLACE FUNCTION orders.forget_customer(who uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$
  UPDATE orders.orders
     SET customer_id = NULL, customer_name = 'Cuenta eliminada', customer_phone = '', notes = '', invoice = NULL, service_stars = NULL
   WHERE customer_id = who;
  UPDATE orders.coupons SET customer_id = NULL, customer_name = '' WHERE customer_id = who;
  UPDATE orders.coupon_cards SET claimed_by = NULL WHERE claimed_by = who;
$$;
