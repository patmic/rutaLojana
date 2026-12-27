-- Bitácora de pedidos: cada paso con su hora y quién lo dio. Dueño: orders-service.
--
-- La escribe un trigger, así que ningún cambio de estado queda sin anotar, y el
-- servicio no puede corregirla ni borrarla.
CREATE TABLE orders.order_log (
  log_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id app.tenant_id NOT NULL,
  order_id  uuid NOT NULL,
  -- Los estados del cobro y de la cocina, y qr_hidden al quitar el QR.
  step      text NOT NULL CHECK (step IN ('pending', 'confirmed', 'payment', 'qr_hidden', 'paid', 'cancelled',
                                          'queued', 'preparing', 'ready', 'delivered')),
  -- Nombre y perfil de quien lo hizo. Un cliente queda como "Cliente", sin sus
  -- datos. NULL en lo anterior a la bitácora, cuando no se guardaba.
  actor     text,
  logged_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, order_id) REFERENCES orders.orders (tenant_id, order_id) ON DELETE CASCADE
);
CREATE INDEX order_log_order_idx ON orders.order_log (tenant_id, order_id, log_id);

-- De los pedidos que ya existían se conoce la hora de algunos pasos.
INSERT INTO orders.order_log (tenant_id, order_id, step, logged_at)
SELECT o.tenant_id, o.order_id, s.step, s.at
  FROM orders.orders o
 CROSS JOIN LATERAL (VALUES ('pending', o.created_at), ('confirmed', o.confirmed_at),
                            ('ready', o.ready_at), ('paid', o.paid_at)) AS s (step, at)
 WHERE s.at IS NOT NULL
 ORDER BY s.at;

CREATE FUNCTION orders.log_step() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE who text := nullif(current_setting('app.actor', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO orders.order_log (tenant_id, order_id, step, actor) VALUES (NEW.tenant_id, NEW.order_id, NEW.status, who);
    RETURN NULL;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO orders.order_log (tenant_id, order_id, step, actor)
    VALUES (NEW.tenant_id, NEW.order_id,
            CASE WHEN OLD.status = 'payment' AND NEW.status = 'confirmed' THEN 'qr_hidden' ELSE NEW.status END, who);
  END IF;
  IF NEW.kitchen_status IS DISTINCT FROM OLD.kitchen_status THEN
    INSERT INTO orders.order_log (tenant_id, order_id, step, actor) VALUES (NEW.tenant_id, NEW.order_id, NEW.kitchen_status, who);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER log_step AFTER INSERT OR UPDATE ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION orders.log_step();

ALTER TABLE orders.order_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.order_log FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON orders.order_log
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

GRANT SELECT, INSERT ON orders.order_log TO svc_orders;
