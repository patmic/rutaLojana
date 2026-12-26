-- Telemetría y alertas. Dueño: observability-service.

CREATE SCHEMA observability;

-- tenant_id admite NULL y no tiene clave foránea: hay que poder registrar
-- eventos de la plataforma y errores que citan un negocio inexistente.
CREATE TABLE observability.events (
  event_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   text,
  trace_id    text,
  source      text NOT NULL CHECK (source IN ('frontend', 'backend')),
  module      text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('request', 'js_error', 'mf_load', 'mf_load_error', 'web_vital', 'log')),
  level       text NOT NULL DEFAULT 'info' CHECK (level IN ('debug', 'info', 'warning', 'error')),
  message     text NOT NULL DEFAULT '',
  duration_ms double precision CHECK (duration_ms >= 0),
  http_status int,
  payload     jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(payload) = 'object'),
  occurred_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_received_idx ON observability.events (received_at DESC);
CREATE INDEX events_tenant_idx   ON observability.events (tenant_id, module, received_at DESC);
CREATE INDEX events_trace_idx    ON observability.events (trace_id) WHERE trace_id IS NOT NULL;

CREATE TABLE observability.alerts (
  alert_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id   text,
  module      text NOT NULL,
  error_rate  double precision NOT NULL CHECK (error_rate BETWEEN 0 AND 1),
  threshold   double precision NOT NULL,
  opened_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
-- Como máximo una alerta abierta por negocio y módulo.
CREATE UNIQUE INDEX alerts_open_key ON observability.alerts (tenant_id, module)
  NULLS NOT DISTINCT WHERE resolved_at IS NULL;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['events', 'alerts'] LOOP
    EXECUTE format('ALTER TABLE observability.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE observability.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON observability.%I
                      USING (tenant_id = app.current_tenant_id())
                      WITH CHECK (tenant_id = app.current_tenant_id())', t);
    EXECUTE format('CREATE POLICY superadmin ON observability.%I TO svc_observability
                      USING (app.is_superadmin())
                      WITH CHECK (app.is_superadmin())', t);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA observability TO svc_observability;
-- Los eventos no se modifican. DELETE existe para la limpieza por antigüedad.
GRANT SELECT, INSERT, DELETE ON observability.events TO svc_observability;
GRANT SELECT, INSERT, UPDATE ON observability.alerts TO svc_observability;
