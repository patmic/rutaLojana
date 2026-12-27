-- Despacho lleva el pedido completo: lo confirma, lo pasa por la cocina, lo
-- entrega y lo cobra. Salón y cocina siguen para quien reparte ese trabajo.
ALTER TABLE tenancy.users
  DROP CONSTRAINT users_job_check,
  ADD CONSTRAINT users_job_check CHECK (job IN ('despacho', 'salon', 'cocina'));
