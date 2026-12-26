BEGIN;
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM tenancy.tenants) = 0, 'sin negocio no debe verse nada';

  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  ASSERT (SELECT array_agg(tenant_id::text) FROM tenancy.tenants) = ARRAY['tamal-lojano'], 'solo debe verse a sí mismo';
  ASSERT (SELECT theme #>> '{colors,primary}' FROM tenancy.tenant_configs) = '#B45309', 'falta su color propio';
  ASSERT (SELECT config #>> '{theme,colors,primary}' FROM tenancy.templates
           WHERE template_id = 'template-gastronomia') = '#9A3412', 'la plantilla original cambió';

  -- La cuenta de cliente es única, pero cada negocio ve solo a los suyos.
  PERFORM set_config('app.role', 'superadmin', true);
  WITH c AS (INSERT INTO tenancy.customers (email, name, phone) VALUES
      ('uno@prueba.test', 'Uno', '+593990000201'), ('dos@prueba.test', 'Dos', '+593990000202') RETURNING customer_id, email)
  INSERT INTO tenancy.tenant_customers (tenant_id, customer_id)
    SELECT CASE email WHEN 'uno@prueba.test' THEN 'tamal-lojano' ELSE 'el-fogon' END, customer_id FROM c;
  INSERT INTO tenancy.tenant_customers (tenant_id, customer_id)
    SELECT 'el-fogon', customer_id FROM tenancy.customers WHERE email = 'uno@prueba.test';
  INSERT INTO tenancy.login_codes (email, code_hash, expires_at) VALUES ('uno@prueba.test', 'x', now());
  PERFORM set_config('app.role', '', true);
  ASSERT (SELECT array_agg(name) FROM tenancy.customers WHERE email LIKE '%@prueba.test') = ARRAY['Uno'], 'solo debe ver a sus clientes';
  ASSERT (SELECT count(*) FROM tenancy.login_codes) = 0, 'un negocio no debe ver códigos';

  -- El bloqueo vale solo en el negocio que lo puso.
  UPDATE tenancy.tenant_customers SET blocked_at = now();
  ASSERT (SELECT app.customer_blocked(customer_id) FROM tenancy.customers WHERE email = 'uno@prueba.test'), 'debe quedar bloqueado';
  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT NOT app.customer_blocked(customer_id) FROM tenancy.customers WHERE email = 'uno@prueba.test'), 'el bloqueo pasó a otro negocio';
  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);

  -- El administrador de un negocio no crea negocios ni cambia el estado del suyo.
  BEGIN
    UPDATE tenancy.tenants SET status = 'suspended';
    RAISE EXCEPTION 'un negocio cambió su propio estado';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('app.tenant_id', 'cafe-prueba', true);
  BEGIN
    INSERT INTO tenancy.tenants (tenant_id, display_name, contact_name, contact_email, template_id)
    VALUES ('cafe-prueba', 'Café Prueba', 'Prueba', 'prueba@cafe.test', 'template-cafeteria');
    RAISE EXCEPTION 'un negocio se creó sin el superAdmin';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- El superAdmin crea el negocio, clona la plantilla y lo da de baja.
  PERFORM set_config('app.tenant_id', '', true);
  PERFORM set_config('app.role', 'superadmin', true);
  INSERT INTO tenancy.tenants (tenant_id, display_name, contact_name, contact_email, template_id)
  VALUES ('cafe-prueba', 'Café Prueba', 'Prueba', 'prueba@cafe.test', 'template-cafeteria');
  PERFORM tenancy.clone_template('cafe-prueba');
  UPDATE tenancy.tenants SET status = 'closed' WHERE tenant_id = 'cafe-prueba';
  ASSERT (SELECT count(*) FROM tenancy.tenant_modules WHERE tenant_id = 'cafe-prueba') = 4, 'debe tener 4 módulos';
  ASSERT (SELECT array_agg(new_status ORDER BY log_id) FROM tenancy.tenant_status_log
           WHERE tenant_id = 'cafe-prueba') = ARRAY['active', 'closed'], 'debe quedar en el historial';
  ASSERT (SELECT count(*) FROM tenancy.tenants) = 3, 'el superAdmin debe ver todos';
END $$;
ROLLBACK;
