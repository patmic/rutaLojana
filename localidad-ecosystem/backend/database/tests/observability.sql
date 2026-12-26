BEGIN;
DO $$
BEGIN
  PERFORM set_config('app.role', 'superadmin', true);
  INSERT INTO observability.events (tenant_id, trace_id, source, module, kind, occurred_at) VALUES
    ('tamal-lojano', 't1', 'frontend', 'mfe-catalog', 'request', now()),
    ('el-fogon',     't2', 'backend',  'catalog-service', 'request', now()),
    (NULL,           't3', 'backend',  'api-gateway', 'log', now());
  ASSERT (SELECT count(*) FROM observability.events WHERE trace_id IN ('t1', 't2', 't3')) = 3, 'el panel debe ver todo';

  PERFORM set_config('app.role', '', true);
  PERFORM set_config('app.tenant_id', 'el-fogon', true);
  ASSERT (SELECT array_agg(trace_id) FROM observability.events WHERE trace_id IN ('t1', 't2', 't3')) = ARRAY['t2'],
    'un negocio solo debe ver sus eventos';

  BEGIN
    UPDATE observability.events SET message = 'x';
    RAISE EXCEPTION 'modificó un evento';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
