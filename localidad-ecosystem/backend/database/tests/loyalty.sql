BEGIN;
DO $$
DECLARE c uuid := gen_random_uuid(); other uuid := gen_random_uuid(); o uuid := gen_random_uuid();
BEGIN
  ASSERT (SELECT count(*) FROM loyalty.members) = 0, 'sin negocio no debe verse nada';

  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  INSERT INTO loyalty.programs (tenant_id, is_active) VALUES ('tamal-lojano', true) ON CONFLICT (tenant_id) DO UPDATE SET is_active = true;
  INSERT INTO loyalty.members (tenant_id, customer_id, customer_name) VALUES ('tamal-lojano', c, 'Prueba');
  INSERT INTO loyalty.movements (tenant_id, customer_id, delta, reason, order_id, actor) VALUES ('tamal-lojano', c, 2, 'order', o, 'prueba');

  -- Un pedido suma una vez, y nadie queda debiendo sellos.
  BEGIN
    INSERT INTO loyalty.movements (tenant_id, customer_id, delta, reason, order_id, actor) VALUES ('tamal-lojano', c, 2, 'order', o, 'prueba');
    RAISE EXCEPTION 'un pedido sumó dos veces';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO loyalty.movements (tenant_id, customer_id, delta, reason, actor) VALUES ('tamal-lojano', c, -3, 'redeem', 'prueba');
    RAISE EXCEPTION 'canjeó más sellos de los que tenía';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE loyalty.movements SET delta = 50;
    RAISE EXCEPTION 'se cambió un movimiento';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO loyalty.members (tenant_id, customer_id, customer_name) VALUES ('el-fogon', c, 'Cruzado');
    RAISE EXCEPTION 'insertó en otro negocio';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM loyalty.members WHERE customer_id = c) = 0, 'no debe ver clientes ajenos';
  ASSERT (SELECT count(*) FROM loyalty.movements WHERE customer_id = c) = 0, 'no debe ver sellos ajenos';

  -- El cliente ve sus tarjetas en toda la ruta, y ninguna ajena.
  PERFORM set_config('app.tenant_id', '', true);
  PERFORM set_config('app.customer_id', c::text, true);
  ASSERT (SELECT sum(delta) FROM loyalty.movements) = 2, 'el cliente debe ver sus sellos';
  PERFORM set_config('app.customer_id', other::text, true);
  ASSERT (SELECT count(*) FROM loyalty.movements) = 0, 'otro cliente no debe ver sellos ajenos';

  -- El código de la ruta: cada cliente maneja solo el suyo.
  INSERT INTO loyalty.passes VALUES (other, 'Otra persona', '900001', now() + interval '3 minutes');
  PERFORM set_config('app.customer_id', c::text, true);
  ASSERT (SELECT count(*) FROM loyalty.passes) = 0, 'un cliente no debe ver el código de otro';
  BEGIN
    INSERT INTO loyalty.passes VALUES (gen_random_uuid(), 'Ajeno', '900002', now() + interval '3 minutes');
    RAISE EXCEPTION 'creó un código a nombre de otro';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO loyalty.passes VALUES (c, 'Prueba', '900003', now() - interval '1 second');

  -- Un negocio no puede listarlos: ve solo el número exacto que le muestran, si está vigente.
  PERFORM set_config('app.customer_id', '', true);
  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM loyalty.passes) = 0, 'un negocio no debe listar códigos de la ruta';
  PERFORM set_config('app.pass_code', '900001', true);
  ASSERT (SELECT array_agg(code) FROM loyalty.passes) = ARRAY['900001'], 'debe ver solo el código mostrado';
  UPDATE loyalty.passes SET expires_at = now() + interval '1 year';
  ASSERT (SELECT expires_at < now() + interval '1 hour' FROM loyalty.passes), 'un negocio no debe alargar un código';
  PERFORM set_config('app.pass_code', '900003', true);
  ASSERT (SELECT count(*) FROM loyalty.passes) = 0, 'un código vencido no debe verse';
  PERFORM set_config('app.tenant_id', '', true);
  PERFORM set_config('app.pass_code', '900001', true);
  ASSERT (SELECT count(*) FROM loyalty.passes) = 0, 'sin negocio no debe verse ningún código';
END $$;
ROLLBACK;
