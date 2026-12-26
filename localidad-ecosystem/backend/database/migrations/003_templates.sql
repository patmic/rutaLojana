-- Módulos y plantillas base. No son datos de demostración: el alta de
-- negocios los necesita, por eso se cargan siempre.

INSERT INTO tenancy.modules (module_key, name, description, position) VALUES
  ('catalog',      'Carta de servicios', 'Menú interactivo con categorías y productos', 1),
  ('promos',       'Promociones',        'Promociones, cupones y banners animados',     2),
  ('reservations', 'Reservas',           'Reservas en tiempo real',                     3),
  ('orders',       'Pedidos',            'Pedidos con pago por QR en el local',         4);

INSERT INTO tenancy.templates (template_id, name, description, config) VALUES
('template-gastronomia', 'Gastronomía típica', 'Cálida y artesanal, para comida tradicional.', $json$
{
  "theme": {
    "dataTheme": "gastronomia",
    "colors": {
      "primary": "#9A3412", "onPrimary": "#FFFFFF", "accent": "#15803D",
      "background": "#FFFBF5", "surface": "#FFFFFF", "text": "#292017",
      "muted": "#6B5D4F", "border": "#E9DCCB"
    },
    "fonts": { "heading": "Fraunces", "body": "Nunito Sans" },
    "radius": "1rem",
    "motion": { "preset": "suave", "durationMs": 500, "scroll": "fade-up", "lottie": null }
  },
  "modules": {
    "catalog": { "enabled": true, "settings": { "layout": "grid", "showPrices": true } },
    "promos": { "enabled": true, "settings": { "layout": "carousel" } },
    "reservations": { "enabled": false, "settings": {} },
    "orders": { "enabled": true, "settings": {} }
  },
  "content": { "hero": { "title": "Sabor de nuestra tierra", "subtitle": "Recetas de siempre, hechas hoy." } }
}
$json$),
('template-parrilla', 'Parrilla', 'Oscura e intensa, para asaderos y parrilladas.', $json$
{
  "theme": {
    "dataTheme": "parrilla",
    "colors": {
      "primary": "#F97316", "onPrimary": "#1A0F08", "accent": "#FACC15",
      "background": "#14100E", "surface": "#211A17", "text": "#F7EFE9",
      "muted": "#B8A79B", "border": "#3B2F29"
    },
    "fonts": { "heading": "Oswald", "body": "Inter" },
    "radius": "0.375rem",
    "motion": { "preset": "energico", "durationMs": 350, "scroll": "parallax", "lottie": null }
  },
  "modules": {
    "catalog": { "enabled": true, "settings": { "layout": "list", "showPrices": true } },
    "promos": { "enabled": true, "settings": { "layout": "banner" } },
    "reservations": { "enabled": true, "settings": {} },
    "orders": { "enabled": false, "settings": {} }
  },
  "content": { "hero": { "title": "Directo de las brasas", "subtitle": "Cortes a la parrilla para compartir." } }
}
$json$),
('template-cafeteria', 'Cafetería', 'Ligera y serena, para cafés y panaderías.', $json$
{
  "theme": {
    "dataTheme": "cafeteria",
    "colors": {
      "primary": "#6F4E37", "onPrimary": "#FFFFFF", "accent": "#0F766E",
      "background": "#FAF7F2", "surface": "#FFFFFF", "text": "#2B211B",
      "muted": "#6F6259", "border": "#E5DCD1"
    },
    "fonts": { "heading": "DM Serif Display", "body": "DM Sans" },
    "radius": "1.5rem",
    "motion": { "preset": "sutil", "durationMs": 600, "scroll": "fade", "lottie": null }
  },
  "modules": {
    "catalog": { "enabled": true, "settings": { "layout": "grid", "showPrices": true } },
    "promos": { "enabled": false, "settings": {} },
    "reservations": { "enabled": false, "settings": {} },
    "orders": { "enabled": true, "settings": {} }
  },
  "content": { "hero": { "title": "Una pausa con aroma", "subtitle": "Café de altura y pan del día." } }
}
$json$);

-- Clona la plantilla de un negocio recién creado: tema, contenido y módulos.
-- Corre con los permisos de quien la llama, de modo que RLS se sigue aplicando.
CREATE FUNCTION tenancy.clone_template(p_tenant_id text) RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE tpl tenancy.templates;
BEGIN
  SELECT t.* INTO tpl
    FROM tenancy.templates t JOIN tenancy.tenants n USING (template_id)
   WHERE n.tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no existe el negocio %', p_tenant_id USING ERRCODE = 'no_data_found';
  END IF;

  INSERT INTO tenancy.tenant_configs (tenant_id, template_version, theme, content)
  VALUES (p_tenant_id, tpl.version, tpl.config->'theme', tpl.config->'content');

  INSERT INTO tenancy.tenant_modules (tenant_id, module_key, enabled, settings)
  SELECT p_tenant_id, m.key, (m.value->>'enabled')::boolean, coalesce(m.value->'settings', '{}')
    FROM jsonb_each(tpl.config->'modules') AS m;
END $$;
REVOKE ALL ON FUNCTION tenancy.clone_template(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION tenancy.clone_template(text) TO svc_tenant_auth;
