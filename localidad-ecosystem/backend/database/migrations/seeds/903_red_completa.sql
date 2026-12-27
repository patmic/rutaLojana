-- Los dos negocios de demostración con las tres secciones de la ruta: carta,
-- reservas y premios. Datos ficticios.

INSERT INTO tenancy.tenant_modules (tenant_id, module_key, enabled)
SELECT t, m, true FROM unnest(ARRAY['tamal-lojano', 'el-fogon']) t, unnest(ARRAY['reservations', 'orders', 'loyalty', 'promos', 'catalog']) m
ON CONFLICT (tenant_id, module_key) DO UPDATE SET enabled = true;

UPDATE tenancy.tenants SET opening_hours = '{
  "1": [["08:00", "20:30"]], "2": [["08:00", "20:30"]], "3": [["08:00", "20:30"]], "4": [["08:00", "20:30"]],
  "5": [["08:00", "20:30"]], "6": [["08:00", "12:00"], ["15:30", "20:00"]], "7": [["08:00", "12:00"]]
}' WHERE tenant_id = 'tamal-lojano';
UPDATE tenancy.tenants SET opening_hours = '{
  "2": [["12:00", "22:00"]], "3": [["12:00", "22:00"]], "4": [["12:00", "22:00"]],
  "5": [["12:00", "23:00"]], "6": [["12:00", "23:00"]], "7": [["12:00", "17:00"]]
}' WHERE tenant_id = 'el-fogon';

INSERT INTO reservations.settings (tenant_id, capacity_per_slot, max_party_size, slot_minutes, opening_hours) VALUES
  ('tamal-lojano', 24, 8, 60, '{
    "1": [["08:00", "20:00"]], "2": [["08:00", "20:00"]], "3": [["08:00", "20:00"]], "4": [["08:00", "20:00"]],
    "5": [["08:00", "20:00"]], "6": [["08:00", "12:00"], ["15:30", "19:30"]]
  }')
ON CONFLICT (tenant_id) DO NOTHING;

WITH a AS (
  INSERT INTO reservations.areas (tenant_id, name, position) VALUES
    ('tamal-lojano', 'Salón', 1), ('el-fogon', 'Salón', 1), ('el-fogon', 'Terraza', 2)
  RETURNING tenant_id, area_id, name
)
INSERT INTO reservations.tables (tenant_id, area_id, label, seats, note, position)
SELECT a.tenant_id, a.area_id, t.label, t.seats, t.note, t.position
FROM a JOIN (VALUES
  ('tamal-lojano', 'Salón',   'Mesa 1',    2, 'Junto a la ventana', 1),
  ('tamal-lojano', 'Salón',   'Mesa 2',    4, '',                   2),
  ('tamal-lojano', 'Salón',   'Mesa 3',    6, 'Para la familia',    3),
  ('el-fogon',     'Salón',   'Mesa 1',    4, 'Se ve el fuego',     1),
  ('el-fogon',     'Salón',   'Mesa 2',    4, '',                   2),
  ('el-fogon',     'Salón',   'Mesa 3',   12, 'Mesa larga',         3),
  ('el-fogon',     'Terraza', 'Terraza 1', 2, 'Al aire libre',      1),
  ('el-fogon',     'Terraza', 'Terraza 2', 6, 'Al aire libre',      2)
) AS t (tenant_id, area, label, seats, note, position) ON t.tenant_id = a.tenant_id AND t.area = a.name;

INSERT INTO loyalty.programs (tenant_id, is_active, earn_rule, amount_per_stamp, icon, daily_limit) VALUES
  ('tamal-lojano', true, 'amount', 5, 'tamal',    5),
  ('el-fogon',     true, 'visit', NULL, 'parrilla', 2);
INSERT INTO loyalty.rewards (tenant_id, name, description, cost) VALUES
  ('tamal-lojano', 'Café de Loja',          'Una taza de café filtrado.',           4),
  ('tamal-lojano', 'Tamal de cortesía',     'El que prefieras: pollo o chancho.',   8),
  ('el-fogon',     'Limonada para la mesa', 'Una jarra de un litro.',               5),
  ('el-fogon',     'Postre de la casa',     'Uno por persona, a elección.',        10);

-- Ingredientes y opciones: así se ve una carta completa.
UPDATE catalog.products SET
  ingredients = ARRAY['Maíz', 'Pollo', 'Huevo', 'Pasas', 'Hoja de achira'],
  options = '[{"name": "¿Con qué lo acompañas?", "required": false, "max": 1, "choices": [{"name": "Café de Loja", "price": 1.25}, {"name": "Ají de la casa", "price": 0}]}]'
WHERE tenant_id = 'tamal-lojano' AND name = 'Tamal lojano de pollo';
UPDATE catalog.products SET
  ingredients = ARRAY['Lomo fino', 'Sal en grano', 'Papas', 'Ensalada fresca'],
  options = '[{"name": "Término", "required": true, "max": 1, "choices": [{"name": "Medio", "price": 0}, {"name": "Tres cuartos", "price": 0}, {"name": "Bien cocido", "price": 0}]},
              {"name": "Extras", "required": false, "max": 2, "choices": [{"name": "Chimichurri", "price": 0.5}, {"name": "Queso a la parrilla", "price": 2.5}]}]'
WHERE tenant_id = 'el-fogon' AND name = 'Lomo fino a la brasa';
