-- Calificaciones ficticias para los seis negocios de demostración, que tampoco existen.
-- No toca ningún otro negocio: los de la bitácora son reales y no llevan votos inventados.
--
--   docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
--     < ../herramientas/demo/calificaciones.sql
--
-- Se puede repetir: cada votante ficticio tiene siempre el mismo identificador. Para
-- quitarlas: DELETE FROM orders.ratings WHERE customer_id IN
--   (SELECT md5('calificacion-demo-' || n)::uuid FROM generate_series(1, 40) n);
\set ON_ERROR_STOP on
BEGIN;
SELECT setseed(0.42);

-- "good" es la parte de los votos de cinco estrellas.
CREATE TEMP TABLE demo (tenant_id text, votes int, good float) ON COMMIT DROP;
INSERT INTO demo VALUES
  ('tamal-lojano', 38, 0.75), ('el-fogon', 31, 0.55), ('cafe-neblina', 40, 0.85),
  ('mirador-luna-alta', 22, 0.4), ('dulces-abuela-rosa', 27, 0.7), ('mesa-zamora', 14, 0.6);
DELETE FROM demo WHERE tenant_id NOT IN (SELECT tenant_id FROM tenancy.tenants);

INSERT INTO orders.ratings (tenant_id, customer_id, product_id, stars)
SELECT t.tenant_id, md5('calificacion-demo-' || n)::uuid, t.product_id,
       CASE WHEN random() < t.good THEN 5 WHEN random() < 0.7 THEN 4 ELSE 3 END
  FROM (SELECT tenant_id, NULL::uuid AS product_id, votes, good FROM demo
        UNION ALL
        SELECT d.tenant_id, p.product_id, 2 + d.votes * (p.position % 4 + 1) / 6, d.good
          FROM demo d JOIN catalog.products p ON p.tenant_id = d.tenant_id
         -- El último de cada categoría queda sin votos, como pasa con un plato nuevo.
         WHERE p.position < (SELECT max(x.position) FROM catalog.products x WHERE x.category_id = p.category_id)) t
 CROSS JOIN LATERAL generate_series(1, t.votes) AS n
ON CONFLICT ON CONSTRAINT ratings_one_vote DO NOTHING;

-- Comentarios ficticios: los lee solo la gerencia de cada negocio de demostración.
UPDATE orders.ratings r SET comment = c.text, updated_at = now() - make_interval(days => c.n * 2)
  FROM (VALUES (1, 'Todo muy rico, y rápido.', 5), (2, 'La comida bien, pero la música estaba muy alta.', 4),
               (3, 'Demoraron en traer la cuenta.', 3), (4, 'Me encantó el café. Volveremos.', 5),
               (5, 'Faltó servilletas en la mesa.', 4)) AS c (n, text, stars)
 WHERE r.product_id IS NULL AND r.customer_id = md5('calificacion-demo-' || c.n)::uuid
   AND r.tenant_id IN (SELECT tenant_id FROM demo);
COMMIT;

SELECT tenant_id, round(avg(stars), 1) AS promedio, count(*) AS votos FROM orders.ratings
 WHERE product_id IS NULL GROUP BY tenant_id ORDER BY tenant_id;
