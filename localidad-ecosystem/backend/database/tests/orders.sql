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

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM orders.orders WHERE order_id = o) = 0, 'no debe ver pedidos ajenos';
  ASSERT (SELECT count(*) FROM orders.payment_settings WHERE tenant_id = 'tamal-lojano') = 0, 'no debe ver el QR ajeno';
  BEGIN
    INSERT INTO orders.order_items (tenant_id, order_id, product_id, name, unit_price, quantity)
    VALUES ('el-fogon', o, gen_random_uuid(), 'Cruzado', 1, 1);
    RAISE EXCEPTION 'agregó productos a un pedido ajeno';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
ROLLBACK;
