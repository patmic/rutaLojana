BEGIN;
DO $$
DECLARE o uuid;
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

  -- Un voto por cliente, y otro negocio no lo ve.
  INSERT INTO orders.ratings (tenant_id, customer_id, stars) VALUES ('tamal-lojano', o, 5);
  BEGIN
    INSERT INTO orders.ratings (tenant_id, customer_id, stars) VALUES ('tamal-lojano', o, 1);
    RAISE EXCEPTION 'un cliente votó dos veces';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM orders.ratings WHERE customer_id = o) = 0, 'no debe ver votos ajenos';

  -- El cliente ve lo suyo en toda la ruta, y nada más.
  PERFORM set_config('app.tenant_id', '', true);
  PERFORM set_config('app.customer_id', (SELECT gen_random_uuid()::text), true);
  ASSERT (SELECT count(*) FROM orders.orders) = 0, 'otro cliente no debe ver pedidos';
  PERFORM set_config('app.customer_id', '', true);

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM orders.orders WHERE order_id = o) = 0, 'no debe ver pedidos ajenos';
  ASSERT (SELECT count(*) FROM orders.order_log WHERE order_id = o) = 0, 'no debe ver la bitácora ajena';
  ASSERT (SELECT count(*) FROM orders.payment_settings WHERE tenant_id = 'tamal-lojano') = 0, 'no debe ver el QR ajeno';
  BEGIN
    INSERT INTO orders.order_items (tenant_id, order_id, product_id, name, unit_price, quantity)
    VALUES ('el-fogon', o, gen_random_uuid(), 'Cruzado', 1, 1);
    RAISE EXCEPTION 'agregó productos a un pedido ajeno';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
ROLLBACK;
