-- Las rutas de muestra están trazadas hasta la esquina real de Tamal Lojano, y su ubicación de
-- prueba quedaba a 340 m: la ruta Norte se veía cortada entre la parada 9 y la 10.
SELECT set_config('app.role', 'superadmin', true), set_config('app.actor', 'seed', true) \g /dev/null

UPDATE tenancy.tenants
   SET address = '18 de Noviembre e Imbabura', latitude = -3.9945731, longitude = -79.204208
 WHERE tenant_id = 'tamal-lojano' AND latitude = -3.99660 AND longitude = -79.20190;
