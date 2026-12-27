BEGIN;
DO $$
DECLARE a uuid; m uuid; r uuid;
BEGIN
  ASSERT (SELECT count(*) FROM reservations.reservations) = 0, 'sin negocio no debe verse nada';

  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  ASSERT (SELECT count(*) FROM reservations.reservations) = 0, 'no debe ver reservas de el-fogon';

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM reservations.reservations WHERE customer_name LIKE 'Cliente Demo%') = 2, 'el-fogon debe ver sus 2 reservas';
  ASSERT (SELECT bool_and(reserved_for > now()) FROM reservations.reservations WHERE customer_name LIKE 'Cliente Demo%'), 'deben ser futuras';

  INSERT INTO reservations.reservations (tenant_id, customer_name, customer_phone, party_size, reserved_for)
  VALUES ('el-fogon', 'Prueba', '+593990000000', 2, now() + interval '1 day');

  BEGIN
    INSERT INTO reservations.reservations (tenant_id, customer_name, customer_phone, party_size, reserved_for)
    VALUES ('tamal-lojano', 'Prueba', '+593990000000', 2, now() + interval '1 day');
    RAISE EXCEPTION 'insertó en otro negocio';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Una mesa no se da dos veces a la misma hora, ni a otro negocio.
  INSERT INTO reservations.areas (tenant_id, name) VALUES ('el-fogon', 'Zona de prueba') RETURNING area_id INTO a;
  INSERT INTO reservations.tables (tenant_id, area_id, label, seats) VALUES ('el-fogon', a, 'P-1', 4) RETURNING table_id INTO m;
  INSERT INTO reservations.reservations (tenant_id, customer_name, party_size, reserved_for, ends_at, table_id)
  VALUES ('el-fogon', 'Prueba', 2, now() + interval '30 days', now() + interval '30 days 1 hour', m) RETURNING reservation_id INTO r;
  BEGIN
    INSERT INTO reservations.reservations (tenant_id, customer_name, party_size, reserved_for, ends_at, table_id)
    VALUES ('el-fogon', 'Otra', 2, now() + interval '30 days 30 minutes', now() + interval '30 days 90 minutes', m);
    RAISE EXCEPTION 'dos reservas tomaron la misma mesa';
  EXCEPTION WHEN exclusion_violation THEN NULL; END;
  BEGIN
    UPDATE reservations.reservations SET status = 'completed' WHERE reservation_id = r;
    RAISE EXCEPTION 'una reserva saltó de pendiente a terminada';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- Al cancelar, la mesa queda libre.
  UPDATE reservations.reservations SET status = 'cancelled' WHERE reservation_id = r;
  INSERT INTO reservations.reservations (tenant_id, customer_name, party_size, reserved_for, ends_at, table_id)
  VALUES ('el-fogon', 'Otra', 2, now() + interval '30 days 30 minutes', now() + interval '30 days 90 minutes', m);
  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  ASSERT (SELECT count(*) FROM reservations.tables WHERE table_id = m) = 0, 'no debe ver mesas ajenas';
END $$;
ROLLBACK;
