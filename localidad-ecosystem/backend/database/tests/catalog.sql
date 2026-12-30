BEGIN;
DO $$
DECLARE foreign_category uuid; n int;
BEGIN
  ASSERT (SELECT count(*) FROM catalog.products) = 0, 'sin negocio no debe verse nada';

  -- La bandera de superAdmin no debe servirle a este rol.
  PERFORM set_config('app.role', 'superadmin', true);
  ASSERT (SELECT count(*) FROM catalog.products) = 0, 'svc_catalog no debe ser superAdmin';

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT bool_and(tenant_id = 'el-fogon') FROM catalog.products), 'el-fogon debe ver solo sus productos';
  SELECT category_id INTO foreign_category FROM catalog.categories LIMIT 1;

  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  ASSERT (SELECT bool_and(tenant_id = 'tamal-lojano') FROM catalog.products), 'tamal-lojano debe ver solo sus productos';

  UPDATE catalog.products SET price = 0 WHERE tenant_id = 'el-fogon';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'no debe modificar otro negocio';
  DELETE FROM catalog.products WHERE tenant_id = 'el-fogon';
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'no debe borrar en otro negocio';

  BEGIN
    INSERT INTO catalog.categories (tenant_id, name) VALUES ('el-fogon', 'Intrusa');
    RAISE EXCEPTION 'insertó en otro negocio';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    UPDATE catalog.products SET tenant_id = 'el-fogon';
    RAISE EXCEPTION 'movió filas a otro negocio';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    INSERT INTO catalog.products (tenant_id, category_id, name, price)
    VALUES ('tamal-lojano', foreign_category, 'Cruzado', 1);
    RAISE EXCEPTION 'usó una categoría de otro negocio';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;

  -- Quien trabaja en un local no ve ni cambia el menú de otro, aunque la pantalla lo pida.
  PERFORM set_config('app.places', gen_random_uuid()::text, true);
  ASSERT (SELECT count(*) FROM catalog.products) + (SELECT count(*) FROM catalog.categories) = 0, 'vio el menú de otro local';
  UPDATE catalog.products SET is_available = false;
  GET DIAGNOSTICS n = ROW_COUNT;
  ASSERT n = 0, 'agotó un plato de otro local';
  BEGIN
    INSERT INTO catalog.categories (tenant_id, name) VALUES ('tamal-lojano', 'De otro local');
    RAISE EXCEPTION 'creó una categoría en otro local';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM set_config('app.places', 'principal', true);
  ASSERT (SELECT count(*) FROM catalog.products) > 0, 'no ve el menú del suyo';

  -- Lo agotado se vuelve a preguntar a las seis horas, y al volver a haber se olvida.
  UPDATE catalog.products SET is_available = true;
  UPDATE catalog.products SET is_available = false WHERE product_id = (SELECT min(product_id::text)::uuid FROM catalog.products);
  ASSERT (SELECT ask_again_at - sold_out_at FROM catalog.products WHERE product_id = (SELECT min(product_id::text)::uuid FROM catalog.products))
         = interval '6 hours', 'no quedó cuándo preguntar';
  UPDATE catalog.products SET is_available = true;
  ASSERT (SELECT count(*) FROM catalog.products WHERE ask_again_at IS NOT NULL) = 0, 'seguiría preguntando por lo que ya hay';
  PERFORM set_config('app.places', '', true);

  BEGIN
    PERFORM 1 FROM tenancy.users;
    RAISE EXCEPTION 'leyó el esquema de otro servicio';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;

-- El contexto muere con la transacción.
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM catalog.products) = 0, 'el contexto sobrevivió a la transacción';
END $$;
