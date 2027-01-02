-- La ruta que una persona está siguiendo: la empieza en la computadora y la continúa en el
-- teléfono. Solo dice en qué parada va; su ubicación nunca llega aquí.
CREATE TABLE tenancy.journeys (
  customer_id uuid PRIMARY KEY REFERENCES tenancy.customers ON DELETE CASCADE,
  -- Sin referencia: 'mi-ruta' la arma la persona, y una ruta puede dejar de existir.
  route_id    text NOT NULL CHECK (route_id ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'),
  -- Las paradas de 'mi-ruta', en el orden en que las eligió. Vacío en las demás.
  stops       text[] NOT NULL DEFAULT '{}' CHECK (cardinality(stops) <= 60),
  stop_id     text NOT NULL CHECK (length(stop_id) <= 63),
  travel      text NOT NULL CHECK (travel IN ('foot', 'car')),
  active      boolean NOT NULL,
  -- Qué equipo la cambió por última vez, para que no se responda a sí mismo.
  device      text NOT NULL CHECK (length(device) BETWEEN 1 AND 64),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Ningún negocio la ve.
ALTER TABLE tenancy.journeys ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenancy.journeys FORCE ROW LEVEL SECURITY;
CREATE POLICY superadmin ON tenancy.journeys TO svc_tenant_auth
  USING (app.is_superadmin()) WITH CHECK (app.is_superadmin());
GRANT SELECT, INSERT, UPDATE, DELETE ON tenancy.journeys TO svc_tenant_auth;
