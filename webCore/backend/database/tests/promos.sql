BEGIN;
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM promos.promotions) = 0, 'sin negocio no debe verse nada';

  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  ASSERT (SELECT bool_and(tenant_id = 'tamal-lojano') FROM promos.promotions), 'tamal-lojano debe ver solo las suyas';

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT bool_and(tenant_id = 'el-fogon') FROM promos.promotions), 'el-fogon debe ver solo las suyas';

  BEGIN
    INSERT INTO promos.promotions (tenant_id, title, kind, starts_at, ends_at)
    VALUES ('tamal-lojano', 'Intrusa', 'announcement', now(), now() + interval '1 day');
    RAISE EXCEPTION 'insertó en otro negocio';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    INSERT INTO promos.promotions (tenant_id, title, kind, starts_at, ends_at)
    VALUES ('el-fogon', 'Sin valor', 'percentage', now(), now() + interval '1 day');
    RAISE EXCEPTION 'aceptó un porcentaje sin valor';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
ROLLBACK;
