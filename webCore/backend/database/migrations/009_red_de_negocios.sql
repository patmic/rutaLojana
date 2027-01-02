-- Lo que la plataforma necesita para negocios reales y para una sola sesión en
-- toda la ruta: horarios, varios locales, equipo, bloqueo de clientes,
-- suscripciones y puestos promocionados. Dueño: tenant-auth-service.

-- El cliente es uno solo en toda la ruta. Con este valor, y sin negocio, una
-- consulta ve únicamente lo suyo en todos los negocios.
CREATE FUNCTION app.current_customer_id() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.customer_id', true), '')::uuid $$;

-- Horario: {"1": [["08:00", "13:00"], ["15:00", "20:00"]]}. La clave es el día
-- ISO (1 = lunes ... 7 = domingo) y un día ausente está cerrado.
ALTER TABLE tenancy.tenants
  ADD COLUMN opening_hours jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(opening_hours) = 'object');

-- Otros locales del mismo negocio. El principal sigue en tenancy.tenants.
CREATE TABLE tenancy.locations (
  location_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  name          text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  address       text NOT NULL DEFAULT '',
  phone         text CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  latitude      double precision CHECK (latitude BETWEEN -90 AND 90),
  longitude     double precision CHECK (longitude BETWEEN -180 AND 180),
  opening_hours jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(opening_hours) = 'object'),
  position      int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name),
  CHECK ((latitude IS NULL) = (longitude IS NULL))
);
CREATE TRIGGER touch BEFORE UPDATE ON tenancy.locations
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Equipo del negocio: atiende pedidos, reservas y premios, pero no cambia la
-- carta, los precios ni los ajustes.
ALTER TABLE tenancy.users
  DROP CONSTRAINT users_role_check,
  ADD COLUMN name text NOT NULL DEFAULT '',
  ADD COLUMN job  text CHECK (job IN ('salon', 'cocina')),
  ADD CONSTRAINT users_role_check CHECK (role IN ('superadmin', 'tenant_admin', 'tenant_staff')),
  ADD CONSTRAINT users_staff_job  CHECK ((role = 'tenant_staff') = (job IS NOT NULL));

ALTER TABLE tenancy.tenant_customers
  ADD COLUMN blocked_at     timestamptz,
  ADD COLUMN blocked_reason text NOT NULL DEFAULT '';

-- Suscripción de cada negocio. Los valores los escribe el superAdmin: aquí no
-- hay precios por defecto.
CREATE TABLE tenancy.subscriptions (
  tenant_id     app.tenant_id PRIMARY KEY REFERENCES tenancy.tenants ON DELETE CASCADE,
  setup_price   numeric(10, 2) NOT NULL DEFAULT 0 CHECK (setup_price >= 0),
  monthly_price numeric(10, 2) NOT NULL DEFAULT 0 CHECK (monthly_price >= 0),
  started_on    date NOT NULL DEFAULT current_date,
  notes         text NOT NULL DEFAULT '',
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER touch BEFORE UPDATE ON tenancy.subscriptions
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Un pago no se borra: se anula, y queda quién lo hizo.
CREATE TABLE tenancy.subscription_payments (
  payment_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id    app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  concept      text NOT NULL CHECK (concept IN ('setup', 'month')),
  amount       numeric(10, 2) NOT NULL CHECK (amount > 0),
  method       text NOT NULL CHECK (method IN ('cash', 'transfer', 'qr', 'other')),
  -- Último día que cubre el pago. NULL en la apertura.
  covers_until date,
  reference    text NOT NULL DEFAULT '',
  actor        text NOT NULL,
  paid_at      timestamptz NOT NULL DEFAULT now(),
  voided_at    timestamptz,
  voided_by    text,
  CHECK ((concept = 'month') = (covers_until IS NOT NULL)),
  CHECK ((voided_at IS NULL) = (voided_by IS NULL))
);
CREATE INDEX subscription_payments_idx ON tenancy.subscription_payments (tenant_id, paid_at DESC);

-- Puestos pagados del portal. Se muestran con la palabra "Promocionado".
CREATE TABLE tenancy.featured (
  featured_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  actor       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX featured_tenant_idx ON tenancy.featured (tenant_id, ends_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['locations', 'subscriptions', 'subscription_payments', 'featured'] LOOP
    EXECUTE format('ALTER TABLE tenancy.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE tenancy.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY superadmin ON tenancy.%I TO svc_tenant_auth
                      USING (app.is_superadmin())
                      WITH CHECK (app.is_superadmin())', t);
  END LOOP;
  -- El negocio ve lo que paga y si está promocionado, pero no lo cambia.
  FOREACH t IN ARRAY ARRAY['subscriptions', 'subscription_payments', 'featured'] LOOP
    EXECUTE format('CREATE POLICY tenant_read ON tenancy.%I FOR SELECT
                      USING (tenant_id = app.current_tenant_id())', t);
  END LOOP;
END $$;
CREATE POLICY tenant_isolation ON tenancy.locations
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON tenancy.locations, tenancy.featured TO svc_tenant_auth;
GRANT SELECT, INSERT, UPDATE ON tenancy.subscriptions, tenancy.subscription_payments TO svc_tenant_auth;

-- Premios es el quinto módulo. Todo negocio nuevo nace con las mismas tres
-- secciones para el cliente: carta, reservas y premios.
INSERT INTO tenancy.modules (module_key, name, description, position) VALUES
  ('loyalty', 'Premios', 'Sellos por cada compra y premios para canjear en el local', 5);

UPDATE tenancy.templates
   SET version = version + 1,
       config = jsonb_set(jsonb_set(jsonb_set(config,
         '{modules,loyalty}', '{"enabled": true, "settings": {}}'),
         '{modules,reservations,enabled}', 'true'),
         '{modules,orders,enabled}', 'true');

UPDATE tenancy.templates SET config = jsonb_set(config, '{theme,scene}', '"montanas"') WHERE template_id = 'template-gastronomia';
UPDATE tenancy.templates SET config = jsonb_set(config, '{theme,scene}', '"brasas"')   WHERE template_id = 'template-parrilla';
UPDATE tenancy.templates SET config = jsonb_set(config, '{theme,scene}', '"vapor"')    WHERE template_id = 'template-cafeteria';

INSERT INTO tenancy.templates (template_id, name, description, config) VALUES
('template-mirador', 'Bar con vista', 'Noche, luces y música, para bares y terrazas.', $json$
{
  "theme": {
    "dataTheme": "mirador", "scene": "noche",
    "colors": {
      "primary": "#E0A93B", "onPrimary": "#171226", "accent": "#7DD3C0",
      "background": "#120E1F", "surface": "#1E1832", "text": "#F4EFFA",
      "muted": "#B3A9C9", "border": "#3A3157"
    },
    "fonts": { "heading": "Syne", "body": "Figtree" },
    "radius": "1.25rem",
    "motion": { "preset": "suave", "durationMs": 480, "scroll": "parallax", "lottie": null }
  },
  "modules": {
    "catalog": { "enabled": true, "settings": { "layout": "grid", "showPrices": true } },
    "promos": { "enabled": true, "settings": { "layout": "banner" } },
    "reservations": { "enabled": true, "settings": {} },
    "orders": { "enabled": true, "settings": {} },
    "loyalty": { "enabled": true, "settings": {} }
  },
  "content": { "hero": { "title": "La ciudad a tus pies", "subtitle": "Buena mesa, música y la mejor vista." } }
}
$json$),
('template-dulceria', 'Dulces y postres', 'Clara y alegre, para postres, heladerías y panaderías.', $json$
{
  "theme": {
    "dataTheme": "dulceria", "scene": "azucar",
    "colors": {
      "primary": "#A8325E", "onPrimary": "#FFFFFF", "accent": "#0E7C66",
      "background": "#FFF7F5", "surface": "#FFFFFF", "text": "#331A24",
      "muted": "#7C5B67", "border": "#F1D9DC"
    },
    "fonts": { "heading": "Gloock", "body": "Karla" },
    "radius": "1.5rem",
    "motion": { "preset": "sutil", "durationMs": 520, "scroll": "fade-up", "lottie": null }
  },
  "modules": {
    "catalog": { "enabled": true, "settings": { "layout": "grid", "showPrices": true } },
    "promos": { "enabled": true, "settings": { "layout": "carousel" } },
    "reservations": { "enabled": true, "settings": {} },
    "orders": { "enabled": true, "settings": {} },
    "loyalty": { "enabled": true, "settings": {} }
  },
  "content": { "hero": { "title": "Algo dulce te espera", "subtitle": "Hecho a mano, todos los días." } }
}
$json$),
('template-mesa', 'Mesa de autor', 'Sobria y elegante, para restaurantes de mantel.', $json$
{
  "theme": {
    "dataTheme": "mesa", "scene": "mantel",
    "colors": {
      "primary": "#1F3D36", "onPrimary": "#F7F3EA", "accent": "#9C6B1E",
      "background": "#F7F3EA", "surface": "#FFFDF8", "text": "#1C2421",
      "muted": "#5F6A64", "border": "#DDD5C3"
    },
    "fonts": { "heading": "Cormorant Garamond", "body": "Mulish" },
    "radius": "0.25rem",
    "motion": { "preset": "sutil", "durationMs": 640, "scroll": "fade", "lottie": null }
  },
  "modules": {
    "catalog": { "enabled": true, "settings": { "layout": "list", "showPrices": true } },
    "promos": { "enabled": false, "settings": {} },
    "reservations": { "enabled": true, "settings": {} },
    "orders": { "enabled": true, "settings": {} },
    "loyalty": { "enabled": true, "settings": {} }
  },
  "content": { "hero": { "title": "La mesa está servida", "subtitle": "Cocina con calma, para quedarse." } }
}
$json$);
