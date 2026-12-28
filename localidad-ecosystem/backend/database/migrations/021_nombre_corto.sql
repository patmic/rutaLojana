-- Nombre para los lugares angostos, como la barra de arriba en el celular. Vacío:
-- se usa el nombre completo, y la pantalla lo corta si no entra.
ALTER TABLE tenancy.tenants
  ADD COLUMN short_name text NOT NULL DEFAULT '' CHECK (length(short_name) <= 24);
