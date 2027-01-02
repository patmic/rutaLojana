-- Negocios de demostración, creados igual que un alta real: el superAdmin
-- registra el negocio y se clona su plantilla.
SELECT set_config('app.role', 'superadmin', true), set_config('app.actor', 'seed', true) \g /dev/null

INSERT INTO tenancy.tenants (tenant_id, display_name, contact_name, contact_email, contact_phone, template_id, address, latitude, longitude) VALUES
  ('tamal-lojano', 'Tamal Lojano', 'Contacto de prueba', 'contacto@tamal-lojano.test', '+593990000101', 'template-gastronomia', 'Ubicación de prueba, centro de Loja', -3.99660, -79.20190),
  ('el-fogon',     'El Fogón',     'Contacto de prueba', 'contacto@el-fogon.test',     '+593990000102', 'template-parrilla',    'Ubicación de prueba, norte de Loja',  -3.97890, -79.20430);

SELECT tenancy.clone_template('tamal-lojano'), tenancy.clone_template('el-fogon') \g /dev/null

-- Personalización de cada negocio sobre su copia de la plantilla.
UPDATE tenancy.tenant_configs
   SET theme   = jsonb_set(theme, '{colors,primary}', '"#B45309"'),
       content = jsonb_set(content, '{hero}', '{"title": "Tamales como en casa", "subtitle": "Envueltos en hoja de achira, al estilo de Loja."}')
 WHERE tenant_id = 'tamal-lojano';

UPDATE tenancy.tenant_configs
   SET content = jsonb_set(content, '{hero}', '{"title": "El Fogón", "subtitle": "Carnes a la brasa y buena mesa."}')
 WHERE tenant_id = 'el-fogon';
