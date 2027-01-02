-- Fotos, modelos 3D y recorridos 360 que sube cada negocio. Los archivos están
-- en el volumen del servicio; aquí queda su ficha. Dueño: media-service.

CREATE SCHEMA media;

CREATE TABLE media.files (
  file_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('photo', 'model', 'panorama')),
  title      text NOT NULL DEFAULT '',
  -- Extensión con la que se guardó: jpg, png o glb.
  extension  text NOT NULL CHECK (extension IN ('jpg', 'png', 'glb')),
  bytes      bigint NOT NULL CHECK (bytes > 0),
  width      int,
  height     int,
  sha256     text NOT NULL,
  actor      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- La misma foto subida dos veces ocupa lugar una sola vez.
  UNIQUE (tenant_id, kind, sha256)
);
CREATE INDEX files_recent_idx ON media.files (tenant_id, kind, created_at DESC);

ALTER TABLE media.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE media.files FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON media.files
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

GRANT USAGE ON SCHEMA media TO svc_media;
GRANT SELECT, INSERT, DELETE ON media.files TO svc_media;
