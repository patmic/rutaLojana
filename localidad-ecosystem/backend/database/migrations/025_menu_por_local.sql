-- Cada local con su propio menú y su equipo, la mesa que piden entre varios, y los cobros
-- de la suscripción con el mes que pagan y el día en que se cobraron.

-- ---- Menú de cada local ---------------------------------------------------------------

-- Antes había un solo menú y una lista de "dónde no hay": quitar un plato en un local lo
-- quitaba en todos. Ahora cada local tiene el suyo. NULL es el local principal.
ALTER TABLE catalog.categories
  ADD COLUMN location_id uuid,
  DROP CONSTRAINT categories_tenant_id_name_key,
  ADD CONSTRAINT categories_place_name_key UNIQUE NULLS NOT DISTINCT (tenant_id, location_id, name),
  ADD FOREIGN KEY (tenant_id, location_id) REFERENCES tenancy.locations (tenant_id, location_id);
ALTER TABLE catalog.products
  ADD COLUMN location_id uuid,
  DROP CONSTRAINT products_tenant_id_name_key,
  ADD CONSTRAINT products_place_name_key UNIQUE NULLS NOT DISTINCT (tenant_id, location_id, name),
  -- Cuándo volver a preguntar si ya hay. NULL: hay, o pidieron no preguntar más.
  ADD COLUMN sold_out_at  timestamptz,
  ADD COLUMN ask_again_at timestamptz;

-- El local de un producto es el de su categoría: nunca se contradicen.
CREATE FUNCTION catalog.product_place() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  SELECT location_id INTO NEW.location_id FROM catalog.categories
   WHERE tenant_id = NEW.tenant_id AND category_id = NEW.category_id;
  RETURN NEW;
END $$;
CREATE TRIGGER product_place BEFORE INSERT OR UPDATE ON catalog.products
  FOR EACH ROW EXECUTE FUNCTION catalog.product_place();

-- Los negocios que ya tenían varios locales: cada uno recibe una copia completa del menú.
-- Lo que ahí "no había" queda agotado, no borrado, para que lo decida su gerencia.
INSERT INTO catalog.categories (tenant_id, name, description, position, is_active, location_id)
SELECT c.tenant_id, c.name, c.description, c.position, c.is_active, l.location_id
  FROM tenancy.locations l JOIN catalog.categories c ON c.tenant_id = l.tenant_id AND c.location_id IS NULL;
INSERT INTO catalog.products (tenant_id, category_id, name, description, price, currency, image_url, tags, attributes, position,
                              is_available, options, ingredients, model_url, image_credit)
SELECT p.tenant_id, there.category_id, p.name, p.description, p.price, p.currency, p.image_url, p.tags, p.attributes, p.position,
       p.is_available AND NOT l.location_id::text = ANY (p.absent_at), p.options, p.ingredients, p.model_url, p.image_credit
  FROM tenancy.locations l
  JOIN catalog.products p ON p.tenant_id = l.tenant_id AND p.location_id IS NULL
  JOIN catalog.categories here ON here.category_id = p.category_id
  JOIN catalog.categories there ON there.tenant_id = l.tenant_id AND there.location_id = l.location_id AND there.name = here.name;
UPDATE catalog.products SET is_available = false WHERE location_id IS NULL AND 'principal' = ANY (absent_at);
ALTER TABLE catalog.products DROP COLUMN absent_at;

-- Lo agotado se vuelve a preguntar a las seis horas, hasta que haya o digan que no.
CREATE FUNCTION catalog.sold_out() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.is_available THEN
    NEW.sold_out_at := NULL;
    NEW.ask_again_at := NULL;
  ELSIF TG_OP = 'INSERT' OR OLD.is_available THEN
    NEW.sold_out_at := now();
    NEW.ask_again_at := now() + interval '6 hours';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sold_out BEFORE INSERT OR UPDATE ON catalog.products
  FOR EACH ROW EXECUTE FUNCTION catalog.sold_out();

-- ---- El equipo de cada local --------------------------------------------------------------

-- Dónde trabaja: identificadores de local o 'principal'. Vacío es en todos. Quien rota
-- lleva varios, o la gerencia se lo cambia.
ALTER TABLE tenancy.users
  ADD COLUMN places text[] NOT NULL DEFAULT '{}' CHECK (cardinality(places) <= 50),
  ADD CONSTRAINT places_only_staff CHECK (places = '{}' OR role = 'tenant_staff');

-- Al borrar un local se va su menú. Quien trabajaba solo ahí pasa al principal: dejarlo sin
-- ninguno le abriría todos.
CREATE FUNCTION tenancy.close_place() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM orders.cash_shifts WHERE tenant_id = OLD.tenant_id AND location_id = OLD.location_id AND closed_at IS NULL) THEN
    RAISE EXCEPTION 'Primero cierra la caja de ese local.' USING ERRCODE = 'RL001';
  END IF;
  DELETE FROM catalog.products WHERE tenant_id = OLD.tenant_id AND location_id = OLD.location_id;
  DELETE FROM catalog.categories WHERE tenant_id = OLD.tenant_id AND location_id = OLD.location_id;
  UPDATE tenancy.users
     SET places = CASE WHEN places = ARRAY[OLD.location_id::text] THEN ARRAY['principal']
                       ELSE array_remove(places, OLD.location_id::text) END
   WHERE tenant_id = OLD.tenant_id AND OLD.location_id::text = ANY (places);
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION tenancy.close_place FROM PUBLIC;
CREATE TRIGGER close_place BEFORE DELETE ON tenancy.locations
  FOR EACH ROW EXECUTE FUNCTION tenancy.close_place();

-- La base aplica el límite en cada consulta, igual que el de cada negocio: una pantalla
-- mal hecha no enseña otro local. Sin app.places, o vacío, se ven todos.
CREATE FUNCTION app.sees_place(place uuid) RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT coalesce(current_setting('app.places', true), '') = ''
      OR coalesce(place::text, 'principal') = ANY (string_to_array(current_setting('app.places', true), ','))
$$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['orders.orders', 'orders.cash_shifts', 'reservations.reservations', 'reservations.areas',
                           'reservations.tables', 'catalog.categories', 'catalog.products'] LOOP
    EXECUTE format('CREATE POLICY own_place ON %s AS RESTRICTIVE USING (app.sees_place(location_id))
                      WITH CHECK (app.sees_place(location_id))', t);
  END LOOP;
END $$;

-- El número de pedido es uno por negocio, aunque quien lo toma vea un solo local.
CREATE FUNCTION orders.next_number(tenant text) RETURNS int
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$
  SELECT coalesce(max(order_number), 0) + 1 FROM orders.orders WHERE tenant_id = tenant;
$$;
REVOKE ALL ON FUNCTION orders.next_number FROM PUBLIC;
GRANT EXECUTE ON FUNCTION orders.next_number TO svc_orders;

-- ---- Pedir entre varios -------------------------------------------------------------------

ALTER TABLE orders.orders
  -- Cómo quieren la cuenta al pedirla: una sola, o cada quien lo suyo.
  ADD COLUMN bill_mode text CHECK (bill_mode IN ('together', 'each')),
  -- Pidió desde su mesa con su nombre, sin crear una cuenta.
  ADD COLUMN is_guest boolean NOT NULL DEFAULT false;
ALTER TABLE orders.settings
  ADD COLUMN guests boolean NOT NULL DEFAULT true;

-- ---- Cobros de la suscripción ---------------------------------------------------------------

ALTER TABLE tenancy.subscription_payments
  -- Primer día que cubre: con covers_until dice qué meses paga.
  ADD COLUMN covers_from date,
  -- El día en que se cobró es paid_at; este, cuándo se anotó.
  ADD COLUMN recorded_at timestamptz NOT NULL DEFAULT now();
UPDATE tenancy.subscription_payments SET recorded_at = paid_at;
-- A los pagos anteriores se les calcula: cada uno empieza donde terminó el que sigue vigente.
UPDATE tenancy.subscription_payments p
   SET covers_from = (SELECT CASE WHEN f.day < p.covers_until THEN f.day END FROM (SELECT coalesce(
         (SELECT max(x.covers_until) FROM tenancy.subscription_payments x
           WHERE x.tenant_id = p.tenant_id AND x.payment_id < p.payment_id AND (x.voided_at IS NULL OR x.voided_at > p.recorded_at)),
         (SELECT s.started_on FROM tenancy.subscriptions s WHERE s.tenant_id = p.tenant_id)) AS day) f)
 WHERE p.concept = 'month';
UPDATE tenancy.subscription_payments SET covers_from = covers_until - 30 WHERE concept = 'month' AND covers_from IS NULL;
ALTER TABLE tenancy.subscription_payments
  ADD CONSTRAINT covers_a_period CHECK ((covers_from IS NULL) = (covers_until IS NULL) AND (covers_from IS NULL OR covers_until > covers_from));
CREATE INDEX subscription_payments_day_idx ON tenancy.subscription_payments (paid_at DESC);
