-- Negocios con varios locales: cada pedido, reserva y zona de mesas sabe de cuál es,
-- y cada producto, en cuáles no hay. El local principal no tiene fila en
-- tenancy.locations: es NULL en location_id y 'principal' en las listas.

ALTER TABLE tenancy.locations ADD UNIQUE (tenant_id, location_id);

-- Locales donde no hay este producto: identificadores de local o 'principal'.
ALTER TABLE catalog.products
  ADD COLUMN absent_at text[] NOT NULL DEFAULT '{}' CHECK (cardinality(absent_at) <= 50);

-- El nombre del local queda escrito en el pedido y en la reserva: si después cambia o
-- se borra, el historial sigue diciendo dónde fue. Vacío si el negocio tiene uno solo.
CREATE FUNCTION app.stamp_place() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
BEGIN
  IF NEW.location_id IS NULL THEN
    NEW.location_name := CASE WHEN EXISTS (SELECT 1 FROM tenancy.locations WHERE tenant_id = NEW.tenant_id)
      THEN 'Local principal' ELSE '' END;
  ELSE
    SELECT name INTO NEW.location_name FROM tenancy.locations
     WHERE tenant_id = NEW.tenant_id AND location_id = NEW.location_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ese local no es del negocio' USING ERRCODE = 'foreign_key_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app.stamp_place FROM PUBLIC;

ALTER TABLE reservations.reservations
  ADD COLUMN location_id   uuid,
  ADD COLUMN location_name text NOT NULL DEFAULT '',
  ADD FOREIGN KEY (tenant_id, location_id) REFERENCES tenancy.locations (tenant_id, location_id)
    ON DELETE SET NULL (location_id);
CREATE TRIGGER stamp_place BEFORE INSERT ON reservations.reservations
  FOR EACH ROW EXECUTE FUNCTION app.stamp_place();

ALTER TABLE orders.orders
  ADD COLUMN location_id    uuid,
  ADD COLUMN location_name  text NOT NULL DEFAULT '',
  -- Pedido para servirse en una reserva: la cocina lo tiene listo a esa hora. Sin clave
  -- foránea: las reservas son de otro servicio, que confirma de quién es.
  ADD COLUMN reservation_id uuid,
  ADD COLUMN scheduled_for  timestamptz,
  ADD CONSTRAINT scheduled_with_reservation CHECK ((reservation_id IS NULL) = (scheduled_for IS NULL)),
  ADD CONSTRAINT reservation_only_dine_in CHECK (reservation_id IS NULL OR mode = 'dine_in'),
  ADD FOREIGN KEY (tenant_id, location_id) REFERENCES tenancy.locations (tenant_id, location_id)
    ON DELETE SET NULL (location_id);
CREATE TRIGGER stamp_place BEFORE INSERT ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION app.stamp_place();

-- Las zonas son de un local, y sus mesas también: "Mesa 1" puede existir en cada uno.
ALTER TABLE reservations.areas
  ADD COLUMN location_id uuid,
  DROP CONSTRAINT areas_tenant_id_name_key,
  ADD UNIQUE NULLS NOT DISTINCT (tenant_id, location_id, name),
  ADD FOREIGN KEY (tenant_id, location_id) REFERENCES tenancy.locations (tenant_id, location_id)
    ON DELETE CASCADE;
ALTER TABLE reservations.tables
  ADD COLUMN location_id uuid,
  DROP CONSTRAINT tables_tenant_id_label_key,
  ADD UNIQUE NULLS NOT DISTINCT (tenant_id, location_id, label);

CREATE FUNCTION reservations.table_place() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  SELECT location_id INTO NEW.location_id FROM reservations.areas
   WHERE tenant_id = NEW.tenant_id AND area_id = NEW.area_id;
  RETURN NEW;
END $$;
CREATE TRIGGER table_place BEFORE INSERT OR UPDATE ON reservations.tables
  FOR EACH ROW EXECUTE FUNCTION reservations.table_place();

CREATE FUNCTION reservations.move_tables() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE reservations.tables SET location_id = NEW.location_id
   WHERE tenant_id = NEW.tenant_id AND area_id = NEW.area_id;
  RETURN NULL;
END $$;
CREATE TRIGGER move_tables AFTER UPDATE OF location_id ON reservations.areas
  FOR EACH ROW WHEN (OLD.location_id IS DISTINCT FROM NEW.location_id)
  EXECUTE FUNCTION reservations.move_tables();
