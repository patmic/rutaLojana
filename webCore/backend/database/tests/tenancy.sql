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
      ('uno@rls.test', 'Uno', '+593990000201'), ('dos@rls.test', 'Dos', '+593990000202') RETURNING customer_id, email)
  INSERT INTO tenancy.tenant_customers (tenant_id, customer_id)
    SELECT CASE email WHEN 'uno@rls.test' THEN 'tamal-lojano' ELSE 'el-fogon' END, customer_id FROM c;
  INSERT INTO tenancy.customer_links (token_hash, email, tenant_id, expires_at) VALUES ('x', 'uno@rls.test', 'tamal-lojano', now());
  INSERT INTO tenancy.journeys (customer_id, route_id, stop_id, travel, active, device)
    SELECT customer_id, 'norte', 'tamal-lojano', 'foot', true, 'x' FROM tenancy.customers WHERE email = 'uno@rls.test';
  PERFORM set_config('app.role', '', true);
  ASSERT (SELECT array_agg(name) FROM tenancy.customers WHERE email IN ('uno@rls.test', 'dos@rls.test')) = ARRAY['Uno'], 'solo debe ver a sus clientes';
  ASSERT (SELECT count(*) FROM tenancy.customer_links) = 0, 'un negocio no debe ver enlaces de acceso';
  ASSERT (SELECT count(*) FROM tenancy.journeys) = 0, 'un negocio no debe ver por dónde va un cliente';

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
  ASSERT (SELECT count(*) FROM tenancy.tenant_modules WHERE tenant_id = 'cafe-prueba') = 5, 'debe tener 5 módulos';
  ASSERT (SELECT array_agg(new_status ORDER BY log_id) FROM tenancy.tenant_status_log
           WHERE tenant_id = 'cafe-prueba') = ARRAY['active', 'closed'], 'debe quedar en el historial';
  ASSERT (SELECT count(*) FROM tenancy.tenants WHERE tenant_id IN ('tamal-lojano', 'el-fogon', 'cafe-prueba')) = 3, 'el superAdmin debe ver todos';

  -- El negocio ve lo que paga y sus puestos promocionados, y no los cambia.
  INSERT INTO tenancy.subscriptions (tenant_id, monthly_price) VALUES ('tamal-lojano', 1), ('el-fogon', 1)
    ON CONFLICT (tenant_id) DO NOTHING;
  INSERT INTO tenancy.locations (tenant_id, name) VALUES ('el-fogon', 'Local de prueba');
  -- Quien trabajaba solo en un local que se cierra pasa al principal: vacío le abriría todos.
  INSERT INTO tenancy.users (tenant_id, email, password_hash, role, name, job, places)
    SELECT 'el-fogon', 'local@prueba.test', 'x', 'tenant_staff', 'Local', 'salon', ARRAY[location_id::text]
      FROM tenancy.locations WHERE tenant_id = 'el-fogon' AND name = 'Local de prueba';
  DELETE FROM tenancy.locations WHERE tenant_id = 'el-fogon' AND name = 'Local de prueba';
  ASSERT (SELECT places FROM tenancy.users WHERE email = 'local@prueba.test') = ARRAY['principal'], 'se quedó sin local, y así los vería todos';
  INSERT INTO tenancy.locations (tenant_id, name) VALUES ('el-fogon', 'Local de prueba');
  BEGIN
    UPDATE tenancy.users SET places = ARRAY['principal'] WHERE tenant_id = 'el-fogon' AND role = 'tenant_admin';
    RAISE EXCEPTION 'se limitó a la gerencia a un local';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- Varios puestos: solo el equipo, y el principal no se repite entre los demás.
  UPDATE tenancy.users SET other_jobs = ARRAY['recepcion', 'cocina'] WHERE email = 'local@prueba.test';
  BEGIN
    UPDATE tenancy.users SET other_jobs = ARRAY['salon'] WHERE email = 'local@prueba.test';
    RAISE EXCEPTION 'el puesto principal quedó repetido';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE tenancy.users SET other_jobs = ARRAY['cocina'] WHERE tenant_id = 'el-fogon' AND role = 'tenant_admin';
    RAISE EXCEPTION 'la gerencia quedó con un puesto del equipo';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- Las rutas son del superAdmin, y un negocio puede estar en varias, una vez en cada una.
  DELETE FROM tenancy.routes;
  INSERT INTO tenancy.routes (route_id, name) VALUES ('prueba-norte', 'Prueba norte'), ('prueba-sur', 'Prueba sur');
  INSERT INTO tenancy.route_stops (tenant_id, route_id, position) VALUES ('el-fogon', 'prueba-norte', 1);
  INSERT INTO tenancy.route_stops (tenant_id, route_id, position) VALUES ('el-fogon', 'prueba-sur', 1);
  BEGIN
    INSERT INTO tenancy.route_stops (tenant_id, route_id, position) VALUES ('el-fogon', 'prueba-sur', 2);
    RAISE EXCEPTION 'un negocio quedó dos veces en una ruta';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  PERFORM set_config('app.role', '', true);
  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  ASSERT (SELECT array_agg(tenant_id::text) FROM tenancy.subscriptions) = ARRAY['tamal-lojano'], 'solo debe ver su suscripción';
  UPDATE tenancy.subscriptions SET monthly_price = 0;
  ASSERT (SELECT monthly_price FROM tenancy.subscriptions) > 0, 'un negocio cambió su precio';
  BEGIN
    INSERT INTO tenancy.featured (tenant_id, starts_at, ends_at, actor) VALUES ('tamal-lojano', now(), now() + interval '1 day', 'x');
    RAISE EXCEPTION 'un negocio se promocionó solo';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT (SELECT count(*) FROM tenancy.routes) + (SELECT count(*) FROM tenancy.route_stops) = 0, 'un negocio no maneja las rutas';
  ASSERT (SELECT count(*) FROM tenancy.locations WHERE tenant_id = 'el-fogon') = 0, 'no debe editar locales ajenos';
END $$;
ROLLBACK;
