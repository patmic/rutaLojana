-- Falla si una migración futura agrega una tabla con tenant_id sin RLS forzado.
DO $$
DECLARE missing text;
BEGIN
  SELECT string_agg(c.oid::regclass::text, ', ') INTO missing
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
   WHERE c.relkind IN ('r', 'p')
     AND NOT (c.relrowsecurity AND c.relforcerowsecurity
              AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid));
  ASSERT missing IS NULL, 'tablas sin RLS: ' || missing;

  ASSERT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname LIKE 'svc\_%' AND (rolsuper OR rolbypassrls)),
    'un rol de servicio puede saltarse RLS';
END $$;
