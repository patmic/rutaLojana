BEGIN;
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM reservations.reservations) = 0, 'sin negocio no debe verse nada';

  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  ASSERT (SELECT count(*) FROM reservations.reservations) = 0, 'no debe ver reservas de el-fogon';

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM reservations.reservations) = 2, 'el-fogon debe ver sus 2 reservas';
  ASSERT (SELECT bool_and(reserved_for > now()) FROM reservations.reservations), 'deben ser futuras';

  INSERT INTO reservations.reservations (tenant_id, customer_name, customer_phone, party_size, reserved_for)
  VALUES ('el-fogon', 'Prueba', '+593990000000', 2, now() + interval '1 day');

  BEGIN
    INSERT INTO reservations.reservations (tenant_id, customer_name, customer_phone, party_size, reserved_for)
    VALUES ('tamal-lojano', 'Prueba', '+593990000000', 2, now() + interval '1 day');
    RAISE EXCEPTION 'insertó en otro negocio';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
