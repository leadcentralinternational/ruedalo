-- ============================================================================
-- RUEDALO — Migración 0012:
--   1) Columna `payout_method_json` en `public.clients` para cobros de anfitrión.
--   2) Corrección de política Storage SELECT en `trip-inspections` por `booking_id`.
--   3) Trigger automático que crea orden de pago pendiente (`public.payouts`) al
--      anfitrión con `host_net_payout_usd` al finalizar un viaje (`completed`).
-- ============================================================================

-- 1. Método de cobro configurado por el anfitrión en Perfil / Datos de cuenta
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS payout_method_json jsonb;

-- 2. Corregir política de lectura cruzada para fotos de entrega/devolución (folder [2] = booking_id UUID o booking_code)
DROP POLICY IF EXISTS "Participants read trip inspection photos" ON storage.objects;
CREATE POLICY "Participants read trip inspection photos"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'trip-inspections'
    AND (
      public.is_admin()
      OR auth.uid()::text = (storage.foldername(name))[1]
      OR EXISTS (
        SELECT 1
        FROM public.bookings b
        WHERE (
          b.id::text = (storage.foldername(name))[2]
          OR b.booking_code = (storage.foldername(name))[2]
        )
        AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
      )
    )
  );

-- 3. Trigger automático: al finalizar un viaje (`completed`), crear orden de pago pendiente para el anfitrión
CREATE OR REPLACE FUNCTION public.auto_create_host_payout_on_complete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_method text;
BEGIN
  IF NEW.status = 'completed' AND (OLD.status IS DISTINCT FROM 'completed') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.payouts p
      WHERE p.booking_id = NEW.id
        AND p.payout_type = 'host_settlement'
    ) THEN
      SELECT COALESCE(
        NULLIF(trim(c.payout_method_json->>'method_name'), ''),
        'Por configurar en perfil'
      )
      INTO v_method
      FROM public.clients c
      WHERE c.id = NEW.host_id;

      INSERT INTO public.payouts (
        booking_id,
        recipient_id,
        payout_type,
        method,
        amount_usd,
        status
      ) VALUES (
        NEW.id,
        NEW.host_id,
        'host_settlement',
        COALESCE(v_method, 'Por configurar en perfil'),
        GREATEST(0, COALESCE(NEW.host_net_payout_usd, 0)),
        'pending'
      );

      INSERT INTO public.notifications (user_id, type, title, body, link_url)
      VALUES (
        NEW.host_id,
        'payout_pending',
        'Orden de pago pendiente (' || NEW.booking_code || ')',
        'El viaje finalizó con éxito. Se generó tu orden de pago por $' ||
          GREATEST(0, COALESCE(NEW.host_net_payout_usd, 0)) ||
          ' USD en administración. Asegúrate de tener tu método de cobro actualizado en Datos de cuenta.',
        '/perfil?tab=datos'
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_create_host_payout_on_complete ON public.bookings;
CREATE TRIGGER trg_auto_create_host_payout_on_complete
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_create_host_payout_on_complete();
