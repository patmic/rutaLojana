-- Calificación de los clientes, de 1 a 5 estrellas. Dueño: orders-service.
--
-- Solo califica quien pagó un pedido. Cada cliente tiene un voto por negocio y uno
-- por plato, que puede cambiar: pedir muchas veces no pesa más.
CREATE TABLE orders.ratings (
  tenant_id   app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  -- NULL: la calificación es del negocio.
  product_id  uuid,
  stars       smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ratings_one_vote UNIQUE NULLS NOT DISTINCT (tenant_id, customer_id, product_id)
);
CREATE INDEX ratings_customer_idx ON orders.ratings (customer_id);

CREATE TRIGGER touch BEFORE UPDATE ON orders.ratings
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE orders.ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders.ratings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON orders.ratings
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
-- El cliente ve las suyas en toda la ruta, y se borran con su cuenta.
CREATE POLICY customer_own ON orders.ratings FOR SELECT USING (customer_id = app.current_customer_id());
CREATE POLICY customer_forget ON orders.ratings FOR DELETE USING (customer_id = app.current_customer_id());
-- El portal muestra el promedio de todos los negocios.
CREATE POLICY superadmin_read ON orders.ratings FOR SELECT TO svc_orders USING (app.is_superadmin());

GRANT SELECT, INSERT, UPDATE, DELETE ON orders.ratings TO svc_orders;
