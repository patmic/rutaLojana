BEGIN;
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM promos.promotions) = 0, 'sin negocio no debe verse nada';

  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  ASSERT (SELECT count(*) FROM promos.promotions) = 2, 'tamal-lojano debe ver 2 promociones';

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM promos.promotions) = 3, 'el-fogon debe ver 3 promociones';
  ASSERT (SELECT count(*) FROM promos.promotions WHERE ends_at < now()) = 1, 'una debe estar vencida';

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
