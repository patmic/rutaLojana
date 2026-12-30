-- Un mes de actividad ficticia para los seis negocios de demostración: así el panel
-- muestra ventas, horas fuertes y búsquedas. No toca ningún otro negocio.
--
--   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
--     < ../herramientas/demo/actividad.sql
--
-- Se puede repetir: primero quita lo que creó la vez anterior, que se reconoce por
-- el nombre "Cliente de prueba" y no tiene cuenta.
\set ON_ERROR_STOP on
BEGIN;
SELECT setseed(0.42);

CREATE TEMP TABLE demo (tenant_id text, per_day int, opens int, closes int) ON COMMIT DROP;
INSERT INTO demo VALUES
  ('tamal-lojano', 9, 8, 20), ('el-fogon', 11, 12, 22), ('cafe-neblina', 10, 8, 20),
  ('mirador-luna-alta', 7, 16, 23), ('dulces-abuela-rosa', 7, 9, 19), ('mesa-zamora', 6, 12, 22);
DELETE FROM demo WHERE tenant_id NOT IN (SELECT tenant_id FROM tenancy.tenants);

DELETE FROM orders.orders WHERE tenant_id IN (SELECT tenant_id FROM demo)
  AND customer_name LIKE 'Cliente de prueba%' AND customer_id IS NULL;
DELETE FROM reservations.reservations WHERE tenant_id IN (SELECT tenant_id FROM demo)
  AND customer_name LIKE 'Cliente de prueba%' AND customer_id IS NULL;
DELETE FROM observability.demand WHERE tenant_id IN (SELECT tenant_id FROM demo)
  OR (tenant_id IS NULL AND kind IN ('search', 'search_empty'));

-- ---- Pedidos: más los fines de semana, con dos picos en el día
CREATE TEMP TABLE moments ON COMMIT DROP AS
SELECT d.tenant_id, gen_random_uuid() AS order_id, at AT TIME ZONE 'America/Guayaquil' AS created_at,
       row_number() OVER (PARTITION BY d.tenant_id ORDER BY at) AS n
FROM demo d
CROSS JOIN generate_series(1, 30) AS ago
CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE 'America/Guayaquil')::date - ago AS day) x
CROSS JOIN LATERAL generate_series(1, round(d.per_day * (0.55 + random() * 0.6)
  * CASE WHEN extract(isodow FROM x.day) IN (5, 6) THEN 1.6 ELSE 1 END)::int) AS k
CROSS JOIN LATERAL (SELECT x.day + make_interval(mins => (60 * (d.opens + (d.closes - d.opens)
  * CASE WHEN (random() + k * 0) < 0.55 THEN 0.25 + random() * 0.2 ELSE 0.65 + random() * 0.3 END))::int) AS at) y;

CREATE TEMP TABLE picks ON COMMIT DROP AS
SELECT m.*, p.product_id, p.name, p.price, 1 + floor(random() * 2.2)::int AS quantity
FROM moments m
CROSS JOIN LATERAL (
  SELECT product_id, name, price FROM catalog.products
  WHERE tenant_id = m.tenant_id AND price IS NOT NULL AND location_id IS NULL
  ORDER BY random() * (1 + position) + m.n * 0 LIMIT 1 + (m.n % 3)::int
) p;

INSERT INTO orders.orders (order_id, tenant_id, order_number, customer_name, customer_phone, status, total, mode,
  table_label, kitchen_status, payment_method, created_at, updated_at, confirmed_at, ready_by, ready_at, paid_at)
SELECT m.order_id, m.tenant_id, coalesce(last.n, 0) + m.n, 'Cliente de prueba ' || (m.n % 40 + 1), '',
  CASE WHEN m.n % 23 = 0 THEN 'cancelled' ELSE 'paid' END, t.total,
  CASE WHEN m.n % 3 = 0 THEN 'pickup' ELSE 'dine_in' END, CASE WHEN m.n % 3 = 0 THEN NULL ELSE 'Mesa ' || (m.n % 5 + 1) END,
  CASE WHEN m.n % 23 = 0 THEN 'queued' ELSE 'delivered' END,
  CASE WHEN m.n % 23 = 0 THEN NULL ELSE (ARRAY['qr', 'cash', 'card', 'transfer', 'cash'])[(m.n % 5 + 1)::int] END,
  m.created_at, m.created_at, m.created_at + interval '2 min', m.created_at + interval '22 min',
  m.created_at + make_interval(mins => 11 + (m.n % 12)::int), CASE WHEN m.n % 23 = 0 THEN NULL ELSE m.created_at + interval '55 min' END
FROM moments m
JOIN (SELECT order_id, sum(price * quantity) AS total FROM picks GROUP BY order_id) t USING (order_id)
LEFT JOIN (SELECT tenant_id::text, max(order_number) AS n FROM orders.orders GROUP BY tenant_id) last USING (tenant_id);

INSERT INTO orders.order_items (tenant_id, order_id, product_id, name, unit_price, quantity)
SELECT tenant_id, order_id, product_id, name, price, quantity FROM picks;

-- La bitácora los anotó con la hora de esta carga: pasa a la suya, con quién dio cada paso.
UPDATE orders.orders o SET cancel_reason = (ARRAY['El cliente se fue', 'Se acabó un plato', 'Pedido repetido', 'Demora'])[(o.order_number % 4) + 1]
FROM moments m WHERE m.order_id = o.order_id AND o.status = 'cancelled';
UPDATE orders.order_log l SET logged_at = CASE WHEN l.step = 'paid' THEN m.created_at + interval '55 min' ELSE m.created_at + interval '8 min' END,
  actor = (ARRAY['María (Salón)', 'Ana (Despachos)', 'Luis (Salón)'])[(m.n % 3 + 1)::int],
  detail = CASE WHEN l.step = 'cancelled' THEN (SELECT cancel_reason FROM orders.orders o WHERE o.order_id = m.order_id) ELSE '' END
FROM moments m WHERE m.order_id = l.order_id;
INSERT INTO orders.order_log (tenant_id, order_id, step, actor, logged_at)
SELECT m.tenant_id, m.order_id, s.step, s.actor, m.created_at + s.after
FROM moments m CROSS JOIN (VALUES ('pending', 'Cliente', interval '0'), ('confirmed', 'Ana (Despachos)', interval '2 min'),
  ('ready', 'José (Cocina)', interval '15 min'), ('delivered', 'María (Salón)', interval '17 min')) AS s (step, actor, after)
WHERE m.n % 23 <> 0;

-- ---- Cierres de caja de las dos últimas semanas: casi siempre cuadra
DELETE FROM orders.cash_shifts WHERE tenant_id IN (SELECT tenant_id FROM demo) AND closed_by = 'Ana (Despachos)' AND opened_by = closed_by;
WITH shifts AS (
  INSERT INTO orders.cash_shifts (tenant_id, opening, opened_by, opened_at, closed_at, closed_by, counted, expected, note)
  SELECT d.tenant_id, 40, 'Ana (Despachos)', x.opens, x.closes, 'Ana (Despachos)', x.should - gap, x.should,
    CASE WHEN gap > 0 THEN 'Me equivoqué en un vuelto' ELSE '' END
  FROM demo d CROSS JOIN generate_series(1, 14) AS ago
  CROSS JOIN LATERAL (SELECT ((now() AT TIME ZONE 'America/Guayaquil')::date - ago + make_interval(hours => d.opens)) AT TIME ZONE 'America/Guayaquil' AS opens,
    ((now() AT TIME ZONE 'America/Guayaquil')::date - ago + make_interval(hours => d.closes, mins => 59)) AT TIME ZONE 'America/Guayaquil' AS closes) h
  CROSS JOIN LATERAL (SELECT h.opens, h.closes, 40 - 3.50 + coalesce(sum(o.total), 0) AS should FROM orders.orders o WHERE o.tenant_id = d.tenant_id
    AND o.status = 'paid' AND o.payment_method = 'cash' AND o.location_id IS NULL AND o.paid_at BETWEEN h.opens AND h.closes) x
  CROSS JOIN LATERAL (SELECT CASE WHEN ago % 5 = 0 THEN 1.25 ELSE 0 END AS gap) g
  RETURNING tenant_id, shift_id, opened_at)
INSERT INTO orders.cash_movements (tenant_id, shift_id, kind, amount, reason, actor, created_at)
SELECT tenant_id, shift_id, 'out', 3.50, 'Hielo', 'Ana (Despachos)', opened_at + interval '2 hours' FROM shifts;

-- ---- Reservas de los próximos días, con mesa y sin cruzarse
INSERT INTO reservations.reservations (tenant_id, customer_name, customer_phone, party_size, reserved_for, ends_at, status, table_id, notes)
SELECT d.tenant_id, 'Cliente de prueba ' || (t.position + ahead * 7 + 1), '+59399000020' || (t.position % 10), least(t.seats, 2 + t.position % 4),
  at, at + make_interval(mins => coalesce(s.slot_minutes, 60)), CASE WHEN (t.position + ahead) % 3 = 0 THEN 'pending' ELSE 'confirmed' END, t.table_id,
  CASE WHEN (t.position + ahead) % 4 = 1 THEN 'Es un cumpleaños' ELSE '' END
FROM demo d
JOIN reservations.tables t ON t.tenant_id = d.tenant_id AND t.position < 4 AND t.is_active
LEFT JOIN reservations.settings s ON s.tenant_id = d.tenant_id
CROSS JOIN generate_series(1, 4) AS ahead
CROSS JOIN LATERAL (SELECT ((now() AT TIME ZONE 'America/Guayaquil')::date + ahead
  + make_interval(hours => CASE WHEN t.position % 2 = 0 THEN greatest(d.opens, 12) ELSE least(d.closes - 2, 19) END))
  AT TIME ZONE 'America/Guayaquil' AS at) x
WHERE (t.position + ahead) % 2 = 0;

-- ---- Visitas, platos mirados y búsquedas
INSERT INTO observability.demand (tenant_id, day, hour, kind, total)
SELECT d.tenant_id, (now() AT TIME ZONE 'America/Guayaquil')::date - ago, h, 'visit',
  1 + floor(random() * d.per_day * 0.9 * exp(-power((h - (d.opens + d.closes) / 2.0 - 2) / 4.0, 2))
    * CASE WHEN extract(isodow FROM (now() AT TIME ZONE 'America/Guayaquil')::date - ago) IN (5, 6) THEN 1.7 ELSE 1 END)::int
FROM demo d CROSS JOIN generate_series(1, 30) AS ago CROSS JOIN generate_series(7, 22) AS h
WHERE h >= d.opens - 1;
INSERT INTO observability.demand (tenant_id, day, hour, kind, total)
SELECT d.tenant_id, (now() AT TIME ZONE 'America/Guayaquil')::date - ago, 13, k.kind, 1 + floor(random() * k.top)::int
FROM demo d CROSS JOIN generate_series(1, 30) AS ago
CROSS JOIN (VALUES ('directions', 5), ('whatsapp', 3), ('reserve', 6), ('loyalty', 4)) AS k (kind, top);
INSERT INTO observability.demand (tenant_id, day, hour, kind, key, total)
SELECT d.tenant_id, (now() AT TIME ZONE 'America/Guayaquil')::date - ago, 12, k.kind, p.name, 1 + floor(random() * k.top)::int
FROM demo d JOIN catalog.products p ON p.tenant_id = d.tenant_id
CROSS JOIN generate_series(2, 30, 4) AS ago CROSS JOIN (VALUES ('product', 9), ('cart', 5)) AS k (kind, top)
WHERE p.price IS NOT NULL AND p.location_id IS NULL;
INSERT INTO observability.demand (tenant_id, day, hour, kind, key, total)
SELECT s.tenant_id, (now() AT TIME ZONE 'America/Guayaquil')::date - ago, 12, s.kind, s.term, 1 + floor(random() * s.top)::int
FROM generate_series(1, 28, 3) AS ago CROSS JOIN (VALUES
  (NULL, 'search', 'tamal', 9), (NULL, 'search', 'café', 8), (NULL, 'search', 'parrilla', 6), (NULL, 'search', 'torta', 4),
  (NULL, 'search_empty', 'pizza', 8), (NULL, 'search_empty', 'sushi', 5), (NULL, 'search_empty', 'encebollado', 7), (NULL, 'search_empty', 'comida vegana', 3),
  ('tamal-lojano', 'search', 'humita', 5), ('tamal-lojano', 'search_empty', 'quimbolito', 6), ('tamal-lojano', 'search_empty', 'jugo de mora', 3),
  ('el-fogon', 'search', 'lomo', 5), ('el-fogon', 'search_empty', 'pollo', 5), ('el-fogon', 'search_empty', 'menú infantil', 4),
  ('cafe-neblina', 'search', 'capuchino', 5), ('cafe-neblina', 'search_empty', 'cheesecake', 4), ('cafe-neblina', 'search_empty', 'leche de avena', 5),
  ('mirador-luna-alta', 'search_empty', 'karaoke', 4), ('dulces-abuela-rosa', 'search_empty', 'sin azúcar', 5), ('mesa-zamora', 'search_empty', 'risotto', 3)
) AS s (tenant_id, kind, term, top)
WHERE s.tenant_id IS NULL OR s.tenant_id IN (SELECT tenant_id FROM demo);
COMMIT;

SELECT tenant_id, count(*) AS pedidos, sum(total) FILTER (WHERE status = 'paid') AS ventas FROM orders.orders
WHERE customer_name LIKE 'Cliente de prueba%' GROUP BY tenant_id ORDER BY tenant_id;
