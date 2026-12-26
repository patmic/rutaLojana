-- Negocios, plantillas, módulos y usuarios. Dueño: tenant-auth-service.

CREATE SCHEMA tenancy;

-- Catálogos globales: no pertenecen a ningún negocio y no llevan RLS.
CREATE TABLE tenancy.modules (
  module_key  text PRIMARY KEY CHECK (module_key ~ '^[a-z][a-z0-9_]*$'),
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  position    int  NOT NULL DEFAULT 0
);

CREATE TABLE tenancy.templates (
  template_id text PRIMARY KEY CHECK (template_id ~ '^template-[a-z0-9-]+$'),
  version     int  NOT NULL DEFAULT 1 CHECK (version > 0),
  name        text NOT NULL,
  description text NOT NULL DEFAULT '',
  config      jsonb NOT NULL
    CHECK (jsonb_typeof(config) = 'object' AND config ?& ARRAY['theme', 'modules', 'content']),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tenancy.tenants (
  tenant_id     app.tenant_id PRIMARY KEY,
  display_name  text NOT NULL CHECK (length(trim(display_name)) > 0),
  contact_name  text NOT NULL,
  contact_email text NOT NULL,
  contact_phone text,
  template_id   text NOT NULL REFERENCES tenancy.templates,
  -- Dominio propio, sin protocolo ni puerto: "tamallojano.com".
  domain        text UNIQUE CHECK (domain ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'),
  -- Ubicación en el mapa del portal. Van las dos coordenadas o ninguna.
  address       text NOT NULL DEFAULT '',
  latitude      double precision CHECK (latitude BETWEEN -90 AND 90),
  longitude     double precision CHECK (longitude BETWEEN -180 AND 180),
  -- closed = dado de baja. Los datos se conservan y se puede reactivar.
  status        text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'suspended', 'closed')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((latitude IS NULL) = (longitude IS NULL))
);

-- Copia de la plantilla hecha al crear el negocio. Editarla no afecta a la
-- plantilla original ni a los demás negocios.
CREATE TABLE tenancy.tenant_configs (
  tenant_id        app.tenant_id PRIMARY KEY REFERENCES tenancy.tenants ON DELETE CASCADE,
  template_version int   NOT NULL,
  theme            jsonb NOT NULL CHECK (jsonb_typeof(theme) = 'object'),
  content          jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(content) = 'object'),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tenancy.tenant_modules (
  tenant_id  app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  module_key text NOT NULL REFERENCES tenancy.modules,
  enabled    boolean NOT NULL DEFAULT true,
  settings   jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, module_key)
);

-- tenant_id es NULL solo para el superAdmin.
CREATE TABLE tenancy.users (
  user_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     app.tenant_id REFERENCES tenancy.tenants ON DELETE CASCADE,
  email         text NOT NULL,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('superadmin', 'tenant_admin')),
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'superadmin') = (tenant_id IS NULL))
);
CREATE UNIQUE INDEX users_email_key ON tenancy.users (lower(email));
CREATE INDEX users_tenant_idx ON tenancy.users (tenant_id);

-- Clientes de los negocios. La cuenta es una sola para toda Ruta Lojana.
CREATE TABLE tenancy.customers (
  customer_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text NOT NULL,
  name        text NOT NULL CHECK (length(trim(name)) > 0),
  -- Formato internacional, el que usan los enlaces de WhatsApp.
  phone       text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX customers_email_key ON tenancy.customers (lower(email));

-- Negocios en los que el cliente inició sesión. Cada negocio ve solo los suyos.
CREATE TABLE tenancy.tenant_customers (
  tenant_id   app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES tenancy.customers ON DELETE CASCADE,
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, customer_id)
);

-- Códigos de acceso enviados por correo. Se guarda el hash, no el código.
CREATE TABLE tenancy.login_codes (
  email      text PRIMARY KEY,
  code_hash  text NOT NULL,
  attempts   int  NOT NULL DEFAULT 0,
  sent_at    timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

-- Historial de altas, suspensiones y bajas.
CREATE TABLE tenancy.tenant_status_log (
  log_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id  app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  old_status text,
  new_status text NOT NULL,
  actor      text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tenant_status_log_idx ON tenancy.tenant_status_log (tenant_id, changed_at DESC);

CREATE TRIGGER touch BEFORE UPDATE ON tenancy.templates
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON tenancy.tenants
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON tenancy.customers
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON tenancy.tenant_configs
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON tenancy.tenant_modules
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Solo el superAdmin crea negocios, los suspende o los da de baja.
CREATE FUNCTION tenancy.guard_tenant_status() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT app.is_superadmin()
     AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status) THEN
    RAISE EXCEPTION 'solo el superAdmin puede crear negocios o cambiar su estado'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_status BEFORE INSERT OR UPDATE ON tenancy.tenants
  FOR EACH ROW EXECUTE FUNCTION tenancy.guard_tenant_status();

CREATE FUNCTION tenancy.log_tenant_status() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO tenancy.tenant_status_log (tenant_id, new_status, actor)
    VALUES (NEW.tenant_id, NEW.status, coalesce(nullif(current_setting('app.actor', true), ''), current_user));
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO tenancy.tenant_status_log (tenant_id, old_status, new_status, actor)
    VALUES (NEW.tenant_id, OLD.status, NEW.status, coalesce(nullif(current_setting('app.actor', true), ''), current_user));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER log_status AFTER INSERT OR UPDATE ON tenancy.tenants
  FOR EACH ROW EXECUTE FUNCTION tenancy.log_tenant_status();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tenants', 'tenant_configs', 'tenant_modules', 'users', 'tenant_customers', 'tenant_status_log'] LOOP
    EXECUTE format('ALTER TABLE tenancy.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE tenancy.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON tenancy.%I
                      USING (tenant_id = app.current_tenant_id())
                      WITH CHECK (tenant_id = app.current_tenant_id())', t);
    EXECUTE format('CREATE POLICY superadmin ON tenancy.%I TO svc_tenant_auth
                      USING (app.is_superadmin())
                      WITH CHECK (app.is_superadmin())', t);
  END LOOP;
END $$;

-- customers y login_codes no tienen tenant_id: un negocio solo lee a los clientes
-- que lo usaron, y los códigos no los ve nadie más que el servicio.
ALTER TABLE tenancy.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenancy.customers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_read ON tenancy.customers FOR SELECT
  USING (EXISTS (SELECT 1 FROM tenancy.tenant_customers tc
                  WHERE tc.customer_id = customers.customer_id AND tc.tenant_id = app.current_tenant_id()));
CREATE POLICY superadmin ON tenancy.customers TO svc_tenant_auth
  USING (app.is_superadmin()) WITH CHECK (app.is_superadmin());
ALTER TABLE tenancy.login_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenancy.login_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY superadmin ON tenancy.login_codes TO svc_tenant_auth
  USING (app.is_superadmin()) WITH CHECK (app.is_superadmin());

GRANT USAGE ON SCHEMA tenancy TO svc_tenant_auth;
GRANT SELECT ON tenancy.modules TO svc_tenant_auth;
GRANT SELECT, INSERT, UPDATE ON tenancy.templates TO svc_tenant_auth;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON tenancy.tenants, tenancy.tenant_configs, tenancy.tenant_modules, tenancy.users,
     tenancy.customers, tenancy.tenant_customers, tenancy.login_codes TO svc_tenant_auth;
GRANT SELECT, INSERT ON tenancy.tenant_status_log TO svc_tenant_auth;
