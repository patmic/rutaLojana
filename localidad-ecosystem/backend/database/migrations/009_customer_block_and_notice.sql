-- Bloqueo de un cliente en un solo negocio, y anticipación mínima de las reservas.

-- La cuenta es única para Ruta Lojana; el bloqueo pertenece a la relación con cada negocio.
ALTER TABLE tenancy.tenant_customers ADD COLUMN blocked_at timestamptz;

-- Los demás servicios no leen tenancy: esta función responde solo sí o no, y solo
-- sobre el negocio de la transacción.
CREATE FUNCTION app.customer_blocked(customer uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM tenancy.tenant_customers tc
                  WHERE tc.tenant_id = app.current_tenant_id()
                    AND tc.customer_id = customer AND tc.blocked_at IS NOT NULL)
$$;
REVOKE EXECUTE ON FUNCTION app.customer_blocked(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.customer_blocked(uuid)
  TO svc_tenant_auth, svc_promos, svc_reservations, svc_orders;

ALTER TABLE reservations.settings ADD COLUMN min_notice_minutes int NOT NULL DEFAULT 60
  CHECK (min_notice_minutes BETWEEN 0 AND 43200);
