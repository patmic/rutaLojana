-- La puerta del local: lista de espera, sentar en otra mesa, deshacer un toque equivocado
-- y turnos que empiezan más seguido que lo que duran.

ALTER TABLE reservations.settings
  -- Cada cuántos minutos empieza un turno. NULL: cuando termina el anterior (slot_minutes).
  ADD COLUMN start_every int CHECK (start_every IN (15, 20, 30, 45, 60, 90, 120));

ALTER TABLE reservations.reservations
  -- Cuándo se sentaron de verdad.
  ADD COLUMN seated_at timestamptz,
  DROP CONSTRAINT reservations_status_check,
  ADD CONSTRAINT reservations_status_check
    CHECK (status IN ('waiting', 'pending', 'confirmed', 'seated', 'completed', 'cancelled', 'no_show')),
  -- Quien espera todavía no tiene mesa.
  ADD CONSTRAINT waiting_has_no_table CHECK (status <> 'waiting' OR table_id IS NULL);

-- Se agregan las vueltas atrás de "Rechazar", "Cancelar", "No vino" y "Ya se fue", y lo que
-- puede pasar con quien espera. Si la mesa ya se ocupó, lo impide table_is_free.
CREATE OR REPLACE FUNCTION reservations.guard_status() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND (OLD.status, NEW.status) NOT IN (
       ('pending', 'confirmed'), ('pending', 'cancelled'),
       ('confirmed', 'seated'), ('confirmed', 'no_show'), ('confirmed', 'cancelled'), ('confirmed', 'pending'),
       ('seated', 'completed'), ('seated', 'confirmed'),
       ('completed', 'seated'),
       ('no_show', 'seated'), ('no_show', 'confirmed'),
       ('cancelled', 'confirmed'), ('cancelled', 'pending'), ('cancelled', 'waiting'),
       ('waiting', 'seated'), ('waiting', 'cancelled')) THEN
    RAISE EXCEPTION 'una reserva no puede pasar de % a %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
