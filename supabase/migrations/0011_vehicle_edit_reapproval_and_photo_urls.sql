-- ============================================================================
-- RUEDALO — Migración 0011: Edición de vehículos con re-revisión obligatoria,
--           Realtime en vehicle_photos y normalización de URLs R2
-- ============================================================================

-- 1. Actualizar trigger de transiciones vehiculares:
--    - Permite al anfitrión enviar un vehículo `approved` o `paused` de vuelta a
--      `pending_review` al editarlo.
--    - Garantiza en DB que cualquier modificación sustantiva de un vehículo
--      `approved` o `paused` por parte del anfitrión lo regrese automáticamente
--      a `pending_review` para aprobación administrativa.
CREATE OR REPLACE FUNCTION public.guard_vehicle_status_transitions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_substantive_change boolean := false;
BEGIN
  IF current_setting('role', true) = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  v_substantive_change := (
    NEW.make IS DISTINCT FROM OLD.make
    OR NEW.model IS DISTINCT FROM OLD.model
    OR NEW.year IS DISTINCT FROM OLD.year
    OR NEW.plate IS DISTINCT FROM OLD.plate
    OR NEW.body_type IS DISTINCT FROM OLD.body_type
    OR NEW.transmission IS DISTINCT FROM OLD.transmission
    OR NEW.fuel_type IS DISTINCT FROM OLD.fuel_type
    OR NEW.seats IS DISTINCT FROM OLD.seats
    OR NEW.city IS DISTINCT FROM OLD.city
    OR NEW.daily_rate_usd IS DISTINCT FROM OLD.daily_rate_usd
    OR NEW.description IS DISTINCT FROM OLD.description
    OR NEW.airport_delivery_available IS DISTINCT FROM OLD.airport_delivery_available
  );

  -- Si el anfitrión edita campos de un vehículo publicado o pausado, vuelve a revisión
  IF v_substantive_change AND OLD.status IN ('approved', 'paused', 'rejected', 'price_pending_host') THEN
    NEW.status := 'pending_review';
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status IN ('draft', 'rejected', 'price_pending_host', 'approved', 'paused') AND NEW.status = 'pending_review')
      OR (OLD.status = 'price_pending_host' AND NEW.status IN ('approved', 'paused') AND NEW.daily_rate_usd = OLD.daily_rate_usd)
      OR (OLD.status = 'approved' AND NEW.status = 'paused')
      OR (OLD.status = 'paused' AND NEW.status = 'approved')
    ) THEN
      RAISE EXCEPTION 'Transición de estado vehicular no permitida';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Habilitar Realtime en public.vehicle_photos
ALTER TABLE public.vehicle_photos REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'vehicle_photos'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.vehicle_photos;
  END IF;
END
$$;

-- 3. Normalizar public_url existentes que guardaron object_key relativo o dominio placeholder
UPDATE public.vehicle_photos
SET public_url = '/api/storage/r2-image/' || object_key
WHERE object_key IS NOT NULL
  AND (
    public_url IS NULL
    OR public_url NOT LIKE 'http%'
    OR public_url LIKE '%example.com%'
  )
  AND public_url NOT LIKE '/api/storage/r2-image/%';
