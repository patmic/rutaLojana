-- Reservas. Dueño: reservations-service.

CREATE SCHEMA reservations;

CREATE TABLE reservations.settings (
  tenant_id         app.tenant_id PRIMARY KEY REFERENCES tenancy.tenants ON DELETE CASCADE,
  capacity_per_slot int  NOT NULL DEFAULT 20 CHECK (capacity_per_slot > 0),
  max_party_size    int  NOT NULL DEFAULT 10 CHECK (max_party_size > 0),
  slot_minutes      int  NOT NULL DEFAULT 60 CHECK (slot_minutes BETWEEN 15 AND 480),
  timezone          text NOT NULL DEFAULT 'America/Guayaquil',
  -- Clave: día ISO (1 = lunes ... 7 = domingo). Un día ausente está cerrado.
  opening_hours     jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(opening_hours) = 'object'),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reservations.reservations (
  reservation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  -- NULL cuando la reserva la anota el negocio, por ejemplo por teléfono.
  customer_id    uuid,
  customer_name  text NOT NULL CHECK (length(trim(customer_name)) > 0),
  -- Formato internacional, el que usan los enlaces de WhatsApp.
  customer_phone text NOT NULL CHECK (customer_phone ~ '^\+[1-9][0-9]{7,14}$'),
  customer_email text,
  party_size     int  NOT NULL CHECK (party_size > 0),
  reserved_for   timestamptz NOT NULL,
  status         text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show')),
  notes          text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reservations_slot_idx ON reservations.reservations (tenant_id, reserved_for)
  WHERE status IN ('pending', 'confirmed', 'seated');

CREATE INDEX reservations_customer_idx ON reservations.reservations (tenant_id, customer_id, reserved_for DESC)
  WHERE customer_id IS NOT NULL;

CREATE TRIGGER touch BEFORE UPDATE ON reservations.settings
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON reservations.reservations
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- Avisa de cada cambio para la vista en tiempo real. El canal no pasa por RLS,
-- así que lleva solo identificadores: ningún dato del cliente.
CREATE FUNCTION reservations.notify_change() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM pg_notify('reservations_changed', json_build_object(
    'tenant_id', NEW.tenant_id,
    'reservation_id', NEW.reservation_id,
    'status', NEW.status,
    'operation', lower(TG_OP)
  )::text);
  RETURN NULL;
END $$;
CREATE TRIGGER notify_change AFTER INSERT OR UPDATE ON reservations.reservations
  FOR EACH ROW EXECUTE FUNCTION reservations.notify_change();

ALTER TABLE reservations.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE reservations.settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON reservations.settings
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

ALTER TABLE reservations.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE reservations.reservations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON reservations.reservations
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

GRANT USAGE ON SCHEMA reservations TO svc_reservations;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON reservations.settings, reservations.reservations TO svc_reservations;
