-- Pagar y recibir la comida no es irse: la mesa sigue ocupada hasta que el equipo la desocupa.

ALTER TABLE orders.orders
  -- Cuándo se entregó. NULL en lo anterior a esta migración: esas mesas ya no cuentan.
  ADD COLUMN delivered_at timestamptz,
  -- Cuándo dejaron la mesa.
  ADD COLUMN left_at      timestamptz;

CREATE FUNCTION orders.mark_delivery() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.kitchen_status = 'delivered' AND OLD.kitchen_status <> 'delivered' THEN
    NEW.delivered_at := clock_timestamp();
  ELSIF NEW.kitchen_status <> 'delivered' THEN
    NEW.delivered_at := NULL;
    NEW.left_at := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER mark_delivery BEFORE UPDATE ON orders.orders
  FOR EACH ROW EXECUTE FUNCTION orders.mark_delivery();
