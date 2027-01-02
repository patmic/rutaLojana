-- Premios: sellos por compra y canje en el local. Dueño: loyalty-service.
--
-- El saldo es la suma de los movimientos: no se guarda aparte, así no puede
-- quedar distinto de su historial.

CREATE SCHEMA loyalty;

CREATE TABLE loyalty.programs (
  tenant_id        app.tenant_id PRIMARY KEY REFERENCES tenancy.tenants ON DELETE CASCADE,
  is_active        boolean NOT NULL DEFAULT false,
  -- visit: un sello por compra. amount: uno por cada tanto dinero.
  earn_rule        text NOT NULL DEFAULT 'visit' CHECK (earn_rule IN ('visit', 'amount')),
  amount_per_stamp numeric(10, 2) CHECK (amount_per_stamp > 0),
  -- Dibujo que se llena con cada sello.
  icon             text NOT NULL DEFAULT 'tamal'
    CHECK (icon IN ('tamal', 'cafe', 'parrilla', 'postre', 'copa')),
  -- Tope de sellos que el equipo puede dar a una persona en un día.
  daily_limit      int NOT NULL DEFAULT 3 CHECK (daily_limit BETWEEN 1 AND 50),
  -- Solo suman las compras pagadas desde aquí. Cambia al activar o al cambiar la regla.
  active_since     timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (earn_rule = 'visit' OR amount_per_stamp IS NOT NULL)
);

CREATE TABLE loyalty.rewards (
  reward_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '',
  image_url   text,
  cost        int  NOT NULL CHECK (cost BETWEEN 1 AND 100),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name),
  UNIQUE (tenant_id, reward_id)
);

-- Clientes con tarjeta en el negocio. El nombre es una copia, para que el
-- equipo reconozca a la persona en la caja.
CREATE TABLE loyalty.members (
  tenant_id     app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  customer_id   uuid NOT NULL,
  customer_name text NOT NULL,
  joined_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, customer_id)
);

CREATE TABLE loyalty.movements (
  movement_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   app.tenant_id NOT NULL,
  customer_id uuid NOT NULL,
  delta       int  NOT NULL CHECK (delta <> 0),
  reason      text NOT NULL CHECK (reason IN ('order', 'visit', 'redeem', 'adjust')),
  detail      text NOT NULL DEFAULT '',
  order_id    uuid,
  actor       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((reason = 'order') = (order_id IS NOT NULL)),
  CHECK ((reason = 'redeem' AND delta < 0) OR (reason IN ('order', 'visit') AND delta > 0) OR reason = 'adjust'),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES loyalty.members (tenant_id, customer_id) ON DELETE CASCADE
);
CREATE INDEX movements_customer_idx ON loyalty.movements (tenant_id, customer_id, movement_id DESC);
-- Un pedido da sellos una sola vez, aunque se pregunte dos veces a la par.
CREATE UNIQUE INDEX movements_order_key ON loyalty.movements (tenant_id, order_id) WHERE order_id IS NOT NULL;

-- Código corto que el cliente muestra en la caja. Uno vigente por persona.
CREATE TABLE loyalty.codes (
  tenant_id   app.tenant_id NOT NULL,
  customer_id uuid NOT NULL,
  code        text NOT NULL CHECK (code ~ '^[0-9]{6}$'),
  -- NULL: sumar sellos. Con premio: entregarlo.
  reward_id   uuid,
  expires_at  timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, customer_id),
  UNIQUE (tenant_id, code),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES loyalty.members (tenant_id, customer_id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, reward_id) REFERENCES loyalty.rewards (tenant_id, reward_id) ON DELETE CASCADE
);

CREATE TRIGGER touch BEFORE UPDATE ON loyalty.programs
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON loyalty.rewards
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Nadie queda debiendo sellos, ni con dos canjes al mismo tiempo: el servicio
-- toma un candado por persona y esta regla lo comprueba.
CREATE FUNCTION loyalty.guard_balance() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.delta < 0 AND (SELECT coalesce(sum(delta), 0) FROM loyalty.movements
                         WHERE tenant_id = NEW.tenant_id AND customer_id = NEW.customer_id) < 0 THEN
    RAISE EXCEPTION 'no alcanzan los sellos' USING ERRCODE = 'check_violation';
  END IF;
  PERFORM pg_notify('loyalty_changed', json_build_object(
    'tenant_id', NEW.tenant_id, 'customer_id', NEW.customer_id)::text);
  RETURN NULL;
END $$;
CREATE TRIGGER guard_balance AFTER INSERT ON loyalty.movements
  FOR EACH ROW EXECUTE FUNCTION loyalty.guard_balance();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['programs', 'rewards', 'members', 'movements', 'codes'] LOOP
    EXECUTE format('ALTER TABLE loyalty.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE loyalty.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON loyalty.%I
                      USING (tenant_id = app.current_tenant_id())
                      WITH CHECK (tenant_id = app.current_tenant_id())', t);
  END LOOP;
END $$;

-- El cliente ve sus tarjetas de toda la ruta y puede borrarlas. Los programas
-- y los premios activos son públicos: se muestran sin cuenta.
CREATE POLICY customer_own ON loyalty.members   FOR ALL USING (customer_id = app.current_customer_id());
CREATE POLICY customer_own ON loyalty.movements FOR SELECT USING (customer_id = app.current_customer_id());
CREATE POLICY customer_read ON loyalty.programs FOR SELECT
  USING (app.current_customer_id() IS NOT NULL AND is_active);
CREATE POLICY customer_read ON loyalty.rewards FOR SELECT
  USING (app.current_customer_id() IS NOT NULL AND is_active);

GRANT USAGE ON SCHEMA loyalty TO svc_loyalty;
GRANT SELECT, INSERT, UPDATE ON loyalty.programs TO svc_loyalty;
GRANT SELECT, INSERT, UPDATE, DELETE ON loyalty.rewards, loyalty.members, loyalty.codes TO svc_loyalty;
-- Los movimientos no se modifican: una corrección es otro movimiento.
GRANT SELECT, INSERT ON loyalty.movements TO svc_loyalty;
