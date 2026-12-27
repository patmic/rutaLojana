-- Zonas con recorrido 360, mesas, anticipación mínima y estados protegidos.
-- Dueño: reservations-service.

-- Permite que la base impida dos reservas a la vez en la misma mesa.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE reservations.settings
  ADD COLUMN min_notice_minutes int NOT NULL DEFAULT 60 CHECK (min_notice_minutes BETWEEN 0 AND 10080),
  ADD COLUMN max_days_ahead     int NOT NULL DEFAULT 60 CHECK (max_days_ahead BETWEEN 1 AND 365);

CREATE TABLE reservations.areas (
  area_id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  name          text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
  -- Foto de 360 grados. Sin ella, las mesas se eligen en la lista.
  panorama_url  text,
  credit        text NOT NULL DEFAULT '',
  initial_yaw   double precision NOT NULL DEFAULT 0 CHECK (initial_yaw BETWEEN -180 AND 180),
  position      int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name),
  UNIQUE (tenant_id, area_id)
);

CREATE TABLE reservations.tables (
  table_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  area_id    uuid NOT NULL,
  label      text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 20),
  seats      int  NOT NULL CHECK (seats BETWEEN 1 AND 50),
  note       text NOT NULL DEFAULT '',
  -- Lugar de la mesa en la foto de 360 grados. Van los dos o ninguno.
  yaw        double precision CHECK (yaw BETWEEN -180 AND 180),
  pitch      double precision CHECK (pitch BETWEEN -90 AND 90),
  is_active  boolean NOT NULL DEFAULT true,
  position   int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, label),
  UNIQUE (tenant_id, table_id),
  CHECK ((yaw IS NULL) = (pitch IS NULL)),
  FOREIGN KEY (tenant_id, area_id) REFERENCES reservations.areas (tenant_id, area_id) ON DELETE CASCADE
);

CREATE TRIGGER touch BEFORE UPDATE ON reservations.areas
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
CREATE TRIGGER touch BEFORE UPDATE ON reservations.tables
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE reservations.reservations
  ADD COLUMN table_id uuid,
  ADD COLUMN ends_at  timestamptz,
  ADD CONSTRAINT table_needs_end CHECK (table_id IS NULL OR ends_at > reserved_for),
  ADD FOREIGN KEY (tenant_id, table_id) REFERENCES reservations.tables (tenant_id, table_id)
    ON DELETE SET NULL (table_id),
  ADD CONSTRAINT table_is_free EXCLUDE USING gist
    (table_id WITH =, tstzrange(reserved_for, ends_at) WITH &&)
    WHERE (table_id IS NOT NULL AND status IN ('pending', 'confirmed', 'seated'));

-- La misma protección que tienen los pedidos. Las vueltas atrás corrigen un
-- toque equivocado: sentar por error o marcar ausente a quien llegó tarde.
CREATE FUNCTION reservations.guard_status() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND (OLD.status, NEW.status) NOT IN (
       ('pending', 'confirmed'), ('pending', 'cancelled'),
       ('confirmed', 'seated'), ('confirmed', 'no_show'), ('confirmed', 'cancelled'),
       ('seated', 'completed'), ('seated', 'confirmed'),
       ('no_show', 'seated')) THEN
    RAISE EXCEPTION 'una reserva no puede pasar de % a %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_status BEFORE UPDATE ON reservations.reservations
  FOR EACH ROW EXECUTE FUNCTION reservations.guard_status();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['areas', 'tables'] LOOP
    EXECUTE format('ALTER TABLE reservations.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE reservations.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON reservations.%I
                      USING (tenant_id = app.current_tenant_id())
                      WITH CHECK (tenant_id = app.current_tenant_id())', t);
  END LOOP;
END $$;

-- El nombre de una mesa es público, y el cliente lo ve en sus reservas.
CREATE POLICY customer_read ON reservations.tables FOR SELECT
  USING (app.current_customer_id() IS NOT NULL);

-- El cliente ve sus reservas de toda la ruta.
CREATE POLICY customer_read ON reservations.reservations FOR SELECT
  USING (customer_id = app.current_customer_id());

-- Al borrar su cuenta se cancela lo que tenía pendiente y se quitan sus datos.
-- Corre con los permisos del dueño porque cruza todos los negocios.
ALTER TABLE reservations.reservations ALTER COLUMN customer_phone DROP NOT NULL;
CREATE FUNCTION reservations.forget_customer(who uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$
  UPDATE reservations.reservations SET status = 'cancelled'
   WHERE customer_id = who AND status IN ('pending', 'confirmed');
  UPDATE reservations.reservations
     SET customer_id = NULL, customer_name = 'Cuenta eliminada', customer_phone = NULL, customer_email = NULL, notes = ''
   WHERE customer_id = who;
$$;
REVOKE ALL ON FUNCTION reservations.forget_customer FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reservations.forget_customer TO svc_reservations;

GRANT SELECT, INSERT, UPDATE, DELETE ON reservations.areas, reservations.tables TO svc_reservations;
