-- Carta, promociones y reservas de demostración. Precios y personas ficticios.

INSERT INTO catalog.categories (tenant_id, name, position) VALUES
  ('tamal-lojano', 'Tamales y humitas', 1),
  ('tamal-lojano', 'Platos típicos',    2),
  ('tamal-lojano', 'Bebidas',           3),
  ('el-fogon',     'Parrilladas',       1),
  ('el-fogon',     'Cortes',            2),
  ('el-fogon',     'Bebidas',           3);

INSERT INTO catalog.products (tenant_id, category_id, name, description, price, tags, position)
SELECT p.tenant_id, c.category_id, p.name, p.description, p.price, p.tags, p.position
FROM (VALUES
  ('tamal-lojano', 'Tamales y humitas', 'Tamal lojano de pollo', 'Masa de maíz con relleno de pollo, en hoja de achira.',  2.50, ARRAY['popular'],     1),
  ('tamal-lojano', 'Tamales y humitas', 'Tamal lojano de chancho', 'Masa de maíz con relleno de chancho, en hoja de achira.', 2.50, ARRAY['tradicional'], 2),
  ('tamal-lojano', 'Tamales y humitas', 'Humita',                'Choclo tierno molido con queso.',                        1.75, ARRAY['vegetariano'], 3),
  ('tamal-lojano', 'Platos típicos',    'Repe lojano',           'Sopa cremosa de guineo verde con quesillo.',             3.50, ARRAY['vegetariano'], 1),
  ('tamal-lojano', 'Platos típicos',    'Cecina lojana',         'Carne de cerdo oreada y asada, con yuca.',               6.50, ARRAY['popular'],     2),
  ('tamal-lojano', 'Bebidas',           'Café de Loja',          'Café filtrado de la provincia.',                         1.50, ARRAY['caliente'],    1),
  ('tamal-lojano', 'Bebidas',           'Horchata lojana',       'Infusión de hierbas aromáticas.',                        1.25, ARRAY['tradicional'], 2),
  ('el-fogon',     'Parrilladas',       'Parrillada personal',   'Res, cerdo, chorizo y papas.',                           9.50, ARRAY['popular'],     1),
  ('el-fogon',     'Parrilladas',       'Parrillada familiar',   'Selección de carnes para cuatro personas.',             32.00, ARRAY['compartir'],   2),
  ('el-fogon',     'Cortes',            'Lomo fino a la brasa',  '250 g con ensalada y papas.',                           12.00, ARRAY['popular'],     1),
  ('el-fogon',     'Cortes',            'Costillas BBQ',         'Costillas de cerdo glaseadas.',                         10.50, ARRAY['cerdo'],       2),
  ('el-fogon',     'Bebidas',           'Limonada',              'Jarra de un litro.',                                     3.50, ARRAY['fría'],        1)
) AS p (tenant_id, category, name, description, price, tags, position)
JOIN catalog.categories c ON c.tenant_id = p.tenant_id AND c.name = p.category;

-- La tercera promoción de El Fogón ya venció: sirve para probar la vigencia.
INSERT INTO promos.promotions
  (tenant_id, title, description, kind, discount_value, coupon_code, starts_at, ends_at, banner) VALUES
  ('tamal-lojano', 'Docena tamalera',   '15 % de descuento al llevar 12 tamales.', 'percentage',   15,   'DOCENA15', now(), now() + interval '90 days', '{"animation": "slide-in"}'),
  ('tamal-lojano', 'Café de cortesía',  'Un café gratis con cada plato típico.',   'announcement', NULL, NULL,       now(), now() + interval '60 days', '{"animation": "fade"}'),
  ('el-fogon',     'Jueves de 2x1',     'Dos parrilladas personales por una.',     'two_for_one',  NULL, 'JUEVES2X1', now(), now() + interval '90 days', '{"animation": "pulse"}'),
  ('el-fogon',     'Cinco menos',       '5 dólares menos en la parrillada familiar.', 'fixed_amount', 5, 'FOGON5',   now(), now() + interval '30 days', '{"animation": "slide-in"}'),
  ('el-fogon',     'Inauguración',      'Promoción de apertura.',                  'percentage',   20,   'APERTURA20', now() - interval '60 days', now() - interval '30 days', '{}');

INSERT INTO reservations.settings (tenant_id, capacity_per_slot, max_party_size, slot_minutes, opening_hours) VALUES
  ('el-fogon', 40, 12, 90, '{
    "2": ["12:00", "22:00"], "3": ["12:00", "22:00"], "4": ["12:00", "22:00"],
    "5": ["12:00", "23:00"], "6": ["12:00", "23:00"], "7": ["12:00", "17:00"]
  }');

-- Próximo sábado, hora de Ecuador. El módulo está apagado en tamal-lojano.
INSERT INTO reservations.reservations
  (tenant_id, customer_name, customer_phone, party_size, reserved_for, status)
SELECT 'el-fogon', r.name, r.phone, r.party_size,
       (date_trunc('week', now() AT TIME ZONE 'America/Guayaquil') + interval '12 days' + r.at) AT TIME ZONE 'America/Guayaquil',
       r.status
FROM (VALUES
  ('Cliente Demo Uno',  '+593990000001', 4, interval '13 hours', 'confirmed'),
  ('Cliente Demo Dos',  '+593990000002', 2, interval '19 hours', 'pending')
) AS r (name, phone, party_size, at, status);
