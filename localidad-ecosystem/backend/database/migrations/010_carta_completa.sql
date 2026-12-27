-- Carta con precio opcional, opciones por plato, ingredientes y modelo 3D.
-- Dueño: catalog-service.

-- Sin precio, el plato se muestra como "Consultar" y no se puede pedir.
ALTER TABLE catalog.products
  ALTER COLUMN price DROP NOT NULL,
  -- [{"name": "Término", "required": true, "max": 1,
  --   "choices": [{"name": "Tres cuartos", "price": 0}]}]
  ADD COLUMN options      jsonb  NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(options) = 'array'),
  ADD COLUMN ingredients  text[] NOT NULL DEFAULT '{}',
  ADD COLUMN model_url    text,
  -- Autor y licencia de la foto cuando no es del negocio.
  ADD COLUMN image_credit text   NOT NULL DEFAULT '';
