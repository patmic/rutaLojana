-- El cliente entra con correo y contraseña, y acepta su cuenta una sola vez desde
-- un enlace que llega a su correo. Los códigos de 6 números ya no existen.

-- NULL: entra con Google, o su cuenta es anterior y todavía no elige contraseña.
ALTER TABLE tenancy.customers ADD COLUMN password_hash text;

DROP TABLE tenancy.login_codes;

-- Enlaces enviados por correo. Se guarda el hash, no el enlace.
CREATE TABLE tenancy.customer_links (
  token_hash    text PRIMARY KEY,
  email         text NOT NULL,
  -- La que escribió al registrarse. NULL: la elige al abrir el enlace.
  password_hash text,
  -- Negocio desde el que se registró, para volver a él.
  tenant_id     app.tenant_id REFERENCES tenancy.tenants ON DELETE SET NULL,
  sent_at       timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);
CREATE INDEX customer_links_email_idx ON tenancy.customer_links (email);

-- Ningún negocio los ve, aunque el registro haya empezado en su página.
ALTER TABLE tenancy.customer_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenancy.customer_links FORCE ROW LEVEL SECURITY;
CREATE POLICY superadmin ON tenancy.customer_links TO svc_tenant_auth
  USING (app.is_superadmin()) WITH CHECK (app.is_superadmin());

GRANT SELECT, INSERT, UPDATE, DELETE ON tenancy.customer_links TO svc_tenant_auth;
