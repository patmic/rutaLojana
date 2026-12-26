-- Carta de cada negocio. Dueño: catalog-service.

CREATE SCHEMA catalog;

CREATE TABLE catalog.categories (
  category_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(trim(name)) > 0),
  description text NOT NULL DEFAULT '',
  position    int  NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name),
  UNIQUE (tenant_id, category_id)
);

CREATE TABLE catalog.products (
  product_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  category_id  uuid NOT NULL,
  name         text NOT NULL CHECK (length(trim(name)) > 0),
  description  text NOT NULL DEFAULT '',
  price        numeric(10, 2) NOT NULL CHECK (price >= 0),
  currency     char(3) NOT NULL DEFAULT 'USD',
  image_url    text,
  tags         text[] NOT NULL DEFAULT '{}',
  attributes   jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(attributes) = 'object'),
  position     int  NOT NULL DEFAULT 0,
  is_available boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name),
  -- La clave foránea incluye tenant_id porque PostgreSQL no aplica RLS al
  -- comprobarla: con category_id solo, un producto podría apuntar a la
  -- categoría de otro negocio.
  FOREIGN KEY (tenant_id, category_id)
    REFERENCES catalog.categories (tenant_id, category_id) ON DELETE RESTRICT
);
CREATE INDEX products_category_idx ON catalog.products (tenant_id, category_id, position);

CREATE TRIGGER touch BEFORE UPDATE ON catalog.categories
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON catalog.products
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE catalog.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.categories FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON catalog.categories
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

ALTER TABLE catalog.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog.products FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON catalog.products
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

GRANT USAGE ON SCHEMA catalog TO svc_catalog;
GRANT SELECT, INSERT, UPDATE, DELETE ON catalog.categories, catalog.products TO svc_catalog;
