-- Demanda de la ruta: qué se mira, se busca y se pide. Solo cuentas por hora:
-- no guarda quién fue, ni dirección IP, ni identificador del teléfono.
-- Dueño: observability-service.

CREATE TABLE observability.demand (
  -- NULL: actividad en el portal, antes de entrar a un negocio.
  tenant_id text,
  day       date NOT NULL,
  hour      int  NOT NULL CHECK (hour BETWEEN 0 AND 23),
  kind      text NOT NULL CHECK (kind IN
    ('visit', 'product', 'cart', 'search', 'search_empty', 'reserve', 'loyalty', 'directions', 'whatsapp')),
  -- Plato o palabra buscada. Vacío cuando basta con contar.
  key       text NOT NULL DEFAULT '' CHECK (length(key) <= 80),
  total     int  NOT NULL DEFAULT 1 CHECK (total > 0),
  UNIQUE NULLS NOT DISTINCT (tenant_id, day, hour, kind, key)
);
CREATE INDEX demand_day_idx ON observability.demand (day);

ALTER TABLE observability.demand ENABLE ROW LEVEL SECURITY;
ALTER TABLE observability.demand FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON observability.demand FOR SELECT
  USING (tenant_id = app.current_tenant_id());
CREATE POLICY superadmin ON observability.demand TO svc_observability
  USING (app.is_superadmin())
  WITH CHECK (app.is_superadmin());

GRANT SELECT, INSERT, UPDATE, DELETE ON observability.demand TO svc_observability;
