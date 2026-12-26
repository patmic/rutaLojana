-- Funciones de contexto que usan todas las políticas RLS.
--
-- Cada petición debe abrir una transacción y fijar el negocio:
--   SELECT set_config('app.tenant_id', 'tamal-lojano', true);
-- El tercer argumento (true) limita el valor a la transacción, así una conexión
-- devuelta al pool nunca conserva el negocio de la petición anterior.

REVOKE CREATE ON SCHEMA public FROM PUBLIC;

CREATE SCHEMA app;
GRANT USAGE ON SCHEMA app TO PUBLIC;

-- El tenant_id es el mismo texto en el subdominio, el JWT y X-Tenant-ID.
CREATE DOMAIN app.tenant_id AS text
  CHECK (VALUE ~ '^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])$');

-- Sin contexto devuelve NULL, y "tenant_id = NULL" no deja pasar ninguna fila.
CREATE FUNCTION app.current_tenant_id() RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.tenant_id', true), '') $$;

-- superAdmin de Ruta Lojana. Solo tiene efecto en las políticas dirigidas a svc_tenant_auth y
-- svc_observability. Los demás servicios no ganan nada al activarla.
CREATE FUNCTION app.is_superadmin() RETURNS boolean
LANGUAGE sql STABLE
AS $$ SELECT coalesce(current_setting('app.role', true) = 'superadmin', false) $$;

CREATE FUNCTION app.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
