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
END $$;
ROLLBACK;
