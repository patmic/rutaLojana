-- Promociones y cupones. Dueño: promos-service.

CREATE SCHEMA promos;

CREATE TABLE promos.promotions (
  promotion_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      app.tenant_id NOT NULL REFERENCES tenancy.tenants ON DELETE CASCADE,
  title          text NOT NULL CHECK (length(trim(title)) > 0),
  description    text NOT NULL DEFAULT '',
  kind           text NOT NULL CHECK (kind IN ('percentage', 'fixed_amount', 'two_for_one', 'announcement')),
  discount_value numeric(10, 2),
  coupon_code    text CHECK (coupon_code ~ '^[A-Z0-9-]{3,30}$'),
  starts_at      timestamptz NOT NULL,
  ends_at        timestamptz NOT NULL,
  is_active      boolean NOT NULL DEFAULT true,
  banner         jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(banner) = 'object'),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (CASE kind
           WHEN 'percentage'   THEN discount_value IS NOT NULL AND discount_value > 0 AND discount_value <= 100
           WHEN 'fixed_amount' THEN discount_value IS NOT NULL AND discount_value > 0
           ELSE discount_value IS NULL
         END),
  UNIQUE (tenant_id, coupon_code)
);
CREATE INDEX promotions_validity_idx ON promos.promotions (tenant_id, starts_at, ends_at) WHERE is_active;

CREATE TRIGGER touch BEFORE UPDATE ON promos.promotions
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

ALTER TABLE promos.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE promos.promotions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON promos.promotions
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());

GRANT USAGE ON SCHEMA promos TO svc_promos;
GRANT SELECT, INSERT, UPDATE, DELETE ON promos.promotions TO svc_promos;
