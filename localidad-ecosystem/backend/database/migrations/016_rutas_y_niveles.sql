-- La ruta que se camina: salidas con sus paradas en orden y el camino a pie entre
-- ellas. Además, la web propia y el rubro de cada negocio, y los niveles de premios.

-- El cliente llega por dos lados: Ruta Lojana o la web propia del negocio.
ALTER TABLE tenancy.tenants
  ADD COLUMN category    text NOT NULL DEFAULT '' CHECK (length(category) <= 60),
  ADD COLUMN website_url text CHECK (website_url ~ '^https://[^[:space:]]+$' AND length(website_url) <= 300);

CREATE TABLE tenancy.routes (
  route_id   text PRIMARY KEY CHECK (route_id ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'),
  name       text NOT NULL UNIQUE CHECK (length(trim(name)) BETWEEN 1 AND 40),
  position   int  NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Un negocio está en una sola ruta. Si se borra, su parada desaparece con él.
CREATE TABLE tenancy.route_stops (
  tenant_id app.tenant_id PRIMARY KEY REFERENCES tenancy.tenants ON DELETE CASCADE,
  route_id  text NOT NULL REFERENCES tenancy.routes ON DELETE CASCADE,
  position  int  NOT NULL CHECK (position > 0),
  -- Camino a pie desde la parada anterior: [[longitud, latitud], …]. Vacío en la primera.
  path      jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(path) = 'array'),
  meters    int NOT NULL DEFAULT 0 CHECK (meters >= 0),
  UNIQUE (route_id, position)
);

ALTER TABLE tenancy.routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenancy.routes FORCE ROW LEVEL SECURITY;
ALTER TABLE tenancy.route_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenancy.route_stops FORCE ROW LEVEL SECURITY;
CREATE POLICY superadmin ON tenancy.routes TO svc_tenant_auth
  USING (app.is_superadmin()) WITH CHECK (app.is_superadmin());
CREATE POLICY superadmin ON tenancy.route_stops TO svc_tenant_auth
  USING (app.is_superadmin()) WITH CHECK (app.is_superadmin());
GRANT SELECT, INSERT, UPDATE, DELETE ON tenancy.routes, tenancy.route_stops TO svc_tenant_auth;

-- Niveles: [{"name": "Plata", "from": 20, "benefit": "…"}]. Cuentan las estrellas
-- ganadas en total: canjear un premio no baja de nivel.
ALTER TABLE loyalty.programs
  ADD COLUMN levels jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(levels) = 'array'),
  DROP CONSTRAINT programs_icon_check,
  ADD CONSTRAINT programs_icon_check
    CHECK (icon IN ('tamal', 'cafe', 'parrilla', 'postre', 'copa', 'estrella'));
