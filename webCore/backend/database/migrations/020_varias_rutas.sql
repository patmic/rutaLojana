-- Un negocio puede estar en su ruta de zona y además en una temática, como la del café.
-- Dentro de una misma ruta sigue apareciendo una sola vez.
ALTER TABLE tenancy.route_stops
  DROP CONSTRAINT route_stops_pkey,
  ADD PRIMARY KEY (route_id, tenant_id);
CREATE INDEX ON tenancy.route_stops (tenant_id);
