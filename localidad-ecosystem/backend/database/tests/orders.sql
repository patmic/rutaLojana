BEGIN;
DO $$
DECLARE o uuid; turno uuid; firmado uuid; tanda uuid; papel uuid;
BEGIN
  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  INSERT INTO orders.orders (tenant_id, order_number, customer_id, customer_name, customer_phone, total)
  VALUES ('tamal-lojano', 999999, gen_random_uuid(), 'Prueba', '+593990000000', 5) RETURNING order_id INTO o;
  INSERT INTO orders.payment_settings (tenant_id, qr_image, qr_mime) VALUES ('tamal-lojano', '\x00', 'image/png')
  ON CONFLICT (tenant_id) DO NOTHING;

  BEGIN
    UPDATE orders.orders SET status = 'paid' WHERE order_id = o;
    RAISE EXCEPTION 'un pedido se pagó sin confirmarse';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- La cocina no empieza un pedido sin confirmar, y un cobro dice cómo se pagó.
  BEGIN
    UPDATE orders.orders SET kitchen_status = 'preparing' WHERE order_id = o;
    RAISE EXCEPTION 'la cocina empezó un pedido sin confirmar';
  EXCEPTION WHEN check_violation THEN NULL; END;
  UPDATE orders.orders SET status = 'confirmed' WHERE order_id = o;
  UPDATE orders.orders SET kitchen_status = 'preparing' WHERE order_id = o;
  BEGIN
    UPDATE orders.orders SET status = 'paid' WHERE order_id = o;
    RAISE EXCEPTION 'un pedido se cobró sin decir cómo';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- Cada paso queda en la bitácora, y no se puede corregir ni borrar.
  ASSERT (SELECT array_agg(step ORDER BY log_id) FROM orders.order_log WHERE order_id = o)
         = ARRAY['pending', 'confirmed', 'preparing'], 'la bitácora no guardó los pasos';
  BEGIN
    UPDATE orders.order_log SET actor = 'otro' WHERE order_id = o;
    RAISE EXCEPTION 'se pudo cambiar la bitácora';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    DELETE FROM orders.order_log WHERE order_id = o;
    RAISE EXCEPTION 'se pudo borrar la bitácora';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- Lo cobrado no se reescribe; los datos de la persona sí se pueden borrar.
  UPDATE orders.orders SET status = 'paid', payment_method = 'cash' WHERE order_id = o;
  BEGIN
    UPDATE orders.orders SET payment_method = 'card' WHERE order_id = o;
    RAISE EXCEPTION 'se cambió cómo se pagó un pedido cobrado';
  EXCEPTION WHEN check_violation THEN NULL; END;
  UPDATE orders.orders SET customer_name = 'Cuenta eliminada', invoice = NULL WHERE order_id = o;

  -- La caja: una abierta por local, y cerrada ya no se cambia. Lo anotado no se borra.
  UPDATE orders.cash_shifts SET closed_at = now(), counted = 0, expected = 0 WHERE closed_at IS NULL;
  INSERT INTO orders.cash_shifts (tenant_id, opening) VALUES ('tamal-lojano', 10) RETURNING shift_id INTO turno;
  BEGIN
    INSERT INTO orders.cash_shifts (tenant_id, opening) VALUES ('tamal-lojano', 5);
    RAISE EXCEPTION 'abrió dos cajas en el mismo local';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  INSERT INTO orders.cash_movements (tenant_id, shift_id, kind, amount, reason) VALUES ('tamal-lojano', turno, 'out', 2, 'Hielo');
  BEGIN
    DELETE FROM orders.cash_movements WHERE shift_id = turno;
    RAISE EXCEPTION 'se pudo borrar un movimiento de caja';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE orders.cash_shifts SET closed_at = now(), counted = 8, expected = 8 WHERE shift_id = turno;
  BEGIN
    UPDATE orders.cash_shifts SET counted = 100 WHERE shift_id = turno;
    RAISE EXCEPTION 'se cambió una caja cerrada';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO orders.cash_movements (tenant_id, shift_id, kind, amount, reason) VALUES ('tamal-lojano', turno, 'in', 1, 'Tarde');
    RAISE EXCEPTION 'anotó un gasto en una caja cerrada';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- Quién atendió se anota solo: el nombre sin el perfil, y nunca un correo.
  PERFORM set_config('app.actor', 'Ana Ruiz (Salón)', true);
  INSERT INTO orders.orders (tenant_id, order_number, customer_name, customer_phone, total, status, confirmed_at)
  VALUES ('tamal-lojano', 999998, 'Prueba', '', 5, 'confirmed', now()) RETURNING order_id INTO firmado;
  PERFORM set_config('app.actor', 'Luis (Cocina)', true);
  UPDATE orders.orders SET kitchen_status = 'preparing' WHERE order_id = firmado;
  PERFORM set_config('app.actor', 'caja@negocio.test (Despachos)', true);
  UPDATE orders.orders SET status = 'paid', payment_method = 'cash' WHERE order_id = firmado;
  PERFORM set_config('app.actor', '', true);
  ASSERT (SELECT (served_by, cooked_by, dispatched_by) = ('Ana Ruiz', 'Luis', '') FROM orders.orders WHERE order_id = firmado),
         'no quedó quién atendió el pedido';
  -- Entregar deja la hora; regresarlo la borra, y también que se habían ido.
  UPDATE orders.orders SET kitchen_status = 'ready' WHERE order_id = firmado;
  UPDATE orders.orders SET kitchen_status = 'delivered' WHERE order_id = firmado;
  ASSERT (SELECT delivered_at IS NOT NULL FROM orders.orders WHERE order_id = firmado), 'no quedó la hora de entrega';
  UPDATE orders.orders SET left_at = now() WHERE order_id = firmado;
  UPDATE orders.orders SET kitchen_status = 'ready' WHERE order_id = firmado;
  ASSERT (SELECT delivered_at IS NULL AND left_at IS NULL FROM orders.orders WHERE order_id = firmado), 'un pedido sin entregar siguió como terminado';

  -- Un cupón por persona y promoción. Borrar su cuenta deja de señalarla.
  INSERT INTO orders.coupons (tenant_id, promotion_id, code, title, customer_id, customer_name, expires_at)
  VALUES ('tamal-lojano', turno, 'PRUEBA', 'Prueba', o, 'Prueba', now() + interval '1 day');
  BEGIN
    INSERT INTO orders.coupons (tenant_id, promotion_id, code, title, customer_id, expires_at)
    VALUES ('tamal-lojano', turno, 'PRUEBA', 'Prueba', o, now() + interval '1 day');
    RAISE EXCEPTION 'una persona tuvo dos veces el mismo cupón';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  PERFORM orders.forget_customer(o);
  ASSERT NOT EXISTS (SELECT 1 FROM orders.coupons WHERE customer_id = o OR (promotion_id = turno AND customer_name <> '')),
         'el cupón siguió a nombre de quien borró su cuenta';
  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT NOT EXISTS (SELECT 1 FROM orders.coupons WHERE promotion_id = turno), 'un negocio vio los cupones de otro';
  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);

  -- Una tanda de la agencia con dos negocios: cada uno ve lo suyo, y los papeles solo con el código.
  PERFORM set_config('app.tenant_id', '', true), set_config('app.role', 'superadmin', true);
  INSERT INTO orders.coupon_batches (title, ends_at) VALUES ('Prueba', now() + interval '1 day') RETURNING batch_id INTO tanda;
  INSERT INTO orders.coupon_offers (batch_id, tenant_id, position, title, kind, discount_value, quantity)
  VALUES (tanda, 'tamal-lojano', 0, 'A', 'percentage', 10, 1), (tanda, 'el-fogon', 1, 'B', 'percentage', 10, 1);
  INSERT INTO orders.coupon_cards (batch_id, number, code) VALUES (tanda, 1, 'PRUEBA2345') RETURNING card_id INTO papel;
  INSERT INTO orders.card_offers (card_id, offer_id, tenant_id)
  SELECT papel, offer_id, tenant_id FROM orders.coupon_offers WHERE batch_id = tanda;
  PERFORM set_config('app.tenant_id', 'tamal-lojano', true), set_config('app.role', '', true);
  ASSERT (SELECT count(*) FROM orders.coupon_batches WHERE batch_id = tanda) = 1, 'el negocio no ve la tanda donde participa';
  ASSERT (SELECT array_agg(title) FROM orders.coupon_offers WHERE batch_id = tanda) = ARRAY['A'], 'un negocio vio la oferta de otro';
  ASSERT NOT EXISTS (SELECT 1 FROM orders.coupon_cards WHERE batch_id = tanda), 'un negocio pudo listar los papeles de la agencia';
  PERFORM set_config('app.card_code', 'PRUEBA2345', true);
  ASSERT (SELECT count(*) FROM orders.coupon_cards WHERE batch_id = tanda) = 1, 'no se pudo leer el papel que mostraron';
  PERFORM set_config('app.card_code', '', true);
  UPDATE orders.coupon_batches SET cancelled_at = now() WHERE batch_id = tanda;
  ASSERT (SELECT cancelled_at IS NULL FROM orders.coupon_batches WHERE batch_id = tanda), 'un negocio anuló una tanda de la agencia';
  INSERT INTO orders.coupons (tenant_id, offer_id, card_id, code, title, expires_at)
  SELECT 'tamal-lojano', offer_id, papel, 'PRUEBA2345', 'A', now() FROM orders.coupon_offers WHERE batch_id = tanda;
  BEGIN
    INSERT INTO orders.coupons (tenant_id, offer_id, card_id, code, title, expires_at)
    SELECT 'tamal-lojano', offer_id, papel, 'PRUEBA2345', 'A', now() FROM orders.coupon_offers WHERE batch_id = tanda;
    RAISE EXCEPTION 'un papel se usó dos veces';
  EXCEPTION WHEN unique_violation THEN NULL; END;

  -- Un voto por cliente, y otro negocio no lo ve.
  INSERT INTO orders.ratings (tenant_id, customer_id, stars) VALUES ('tamal-lojano', o, 5);
  BEGIN
    INSERT INTO orders.ratings (tenant_id, customer_id, stars) VALUES ('tamal-lojano', o, 1);
    RAISE EXCEPTION 'un cliente votó dos veces';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM orders.ratings WHERE customer_id = o) = 0, 'no debe ver votos ajenos';

  -- Quien trabaja en otro local no ve este pedido ni esta caja, y la numeración sigue siendo una.
  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  PERFORM set_config('app.places', gen_random_uuid()::text, true);
  ASSERT (SELECT count(*) FROM orders.orders) + (SELECT count(*) FROM orders.cash_shifts) = 0, 'vio pedidos o cajas de otro local';
  ASSERT orders.next_number('tamal-lojano') > 999999, 'repetiría un número de pedido';
  BEGIN
    INSERT INTO orders.orders (tenant_id, order_number, customer_name, customer_phone, total)
    VALUES ('tamal-lojano', 1000001, 'Prueba', '', 5);
    RAISE EXCEPTION 'tomó un pedido en otro local';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('app.places', '', true);

  -- El cliente ve lo suyo en toda la ruta, y nada más.
  PERFORM set_config('app.tenant_id', '', true);
  PERFORM set_config('app.customer_id', (SELECT gen_random_uuid()::text), true);
  ASSERT (SELECT count(*) FROM orders.orders) = 0, 'otro cliente no debe ver pedidos';
  PERFORM set_config('app.customer_id', '', true);

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM orders.orders WHERE order_id = o) = 0, 'no debe ver pedidos ajenos';
  ASSERT (SELECT count(*) FROM orders.order_log WHERE order_id = o) = 0, 'no debe ver la bitácora ajena';
  ASSERT (SELECT count(*) FROM orders.payment_settings WHERE tenant_id = 'tamal-lojano') = 0, 'no debe ver el QR ajeno';
  ASSERT (SELECT count(*) FROM orders.cash_shifts WHERE shift_id = turno) = 0, 'no debe ver la caja ajena';
  ASSERT (SELECT count(*) FROM orders.cash_movements WHERE shift_id = turno) = 0, 'no debe ver gastos ajenos';
  BEGIN
    INSERT INTO orders.cash_movements (tenant_id, shift_id, kind, amount, reason) VALUES ('el-fogon', turno, 'out', 1, 'Cruzado');
    RAISE EXCEPTION 'anotó un gasto en una caja ajena';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN
    INSERT INTO orders.order_items (tenant_id, order_id, product_id, name, unit_price, quantity)
    VALUES ('el-fogon', o, gen_random_uuid(), 'Cruzado', 1, 1);
    RAISE EXCEPTION 'agregó productos a un pedido ajeno';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
ROLLBACK;
