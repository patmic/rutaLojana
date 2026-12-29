-- Código del cliente que sirve en cualquier negocio de la ruta: se muestra sin elegir
-- antes dónde está. Uno vigente por persona. Solo suma estrellas; canjear un premio
-- sigue pidiendo el código de ese negocio (loyalty.codes).
CREATE TABLE loyalty.passes (
  customer_id   uuid PRIMARY KEY,
  customer_name text NOT NULL,
  -- Empieza de 5 a 9. Los de un solo negocio van de 0 a 4: así un número dictado
  -- nunca puede ser de dos personas.
  code          text NOT NULL UNIQUE CHECK (code ~ '^[5-9][0-9]{5}$'),
  expires_at    timestamptz NOT NULL
);

ALTER TABLE loyalty.passes ENABLE ROW LEVEL SECURITY;
ALTER TABLE loyalty.passes FORCE ROW LEVEL SECURITY;

CREATE POLICY customer_own ON loyalty.passes FOR ALL
  USING (customer_id = app.current_customer_id())
  WITH CHECK (customer_id = app.current_customer_id());
-- Un negocio ve solo el código exacto que le muestran, y mientras está vigente. No
-- puede listar a los clientes de los demás.
CREATE POLICY shown_read ON loyalty.passes FOR SELECT
  USING (app.current_tenant_id() IS NOT NULL AND expires_at > now()
         AND code = nullif(current_setting('app.pass_code', true), ''));
CREATE POLICY shown_use ON loyalty.passes FOR DELETE
  USING (app.current_tenant_id() IS NOT NULL AND expires_at > now()
         AND code = nullif(current_setting('app.pass_code', true), ''));

GRANT SELECT, INSERT, UPDATE, DELETE ON loyalty.passes TO svc_loyalty;
