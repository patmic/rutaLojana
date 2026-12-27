BEGIN;
DO $$
BEGIN
  PERFORM set_config('app.tenant_id', 'tamal-lojano', true);
  INSERT INTO media.files (tenant_id, kind, extension, bytes, sha256, actor)
  VALUES ('tamal-lojano', 'model', 'glb', 1, repeat('0', 64), 'prueba');
  BEGIN
    INSERT INTO media.files (tenant_id, kind, extension, bytes, sha256, actor)
    VALUES ('el-fogon', 'model', 'glb', 1, repeat('0', 64), 'prueba');
    RAISE EXCEPTION 'subió un archivo a otro negocio';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT count(*) FROM media.files WHERE tenant_id = 'tamal-lojano') = 0, 'no debe ver archivos ajenos';
END $$;
ROLLBACK;
