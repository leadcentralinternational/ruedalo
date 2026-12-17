-- ==============================================================================
-- RUEDALO - Migration 0013: Payout recipient account snapshot
-- Fecha: 2026-12-17
-- Guarda en cada orden de public.payouts el snapshot exacto de la cuenta de cobro
-- del anfitrión (clients.payout_method_json) al que se realiza la liquidación.
-- ==============================================================================

ALTER TABLE public.payouts
  ADD COLUMN IF NOT EXISTS recipient_account_json jsonb;

COMMENT ON COLUMN public.payouts.recipient_account_json IS
  'Snapshot de la cuenta de cobro del anfitrión ({ method_name, fields[] }) a la que se realiza/realizó el pago.';

-- Backfill de órdenes existentes desde el método de cobro actual del anfitrión
UPDATE public.payouts po
SET recipient_account_json = c.payout_method_json
FROM public.clients c
WHERE po.recipient_id = c.id
  AND po.payout_type = 'host_settlement'
  AND po.recipient_account_json IS NULL
  AND c.payout_method_json IS NOT NULL;

-- Actualizar trigger de creación automática de orden pendiente al completar contrato
-- para guardar también el snapshot de la cuenta de cobro configurada por el anfitrión.
CREATE OR REPLACE FUNCTION public.fn_auto_create_host_payout_on_complete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_method text;
  v_account jsonb;
BEGIN
  IF NEW.status = 'completed' AND COALESCE(OLD.status, '') <> 'completed' THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.payouts p
      WHERE p.booking_id = NEW.id
        AND p.payout_type = 'host_settlement'
    ) THEN
      SELECT
        COALESCE(
          NULLIF(TRIM(c.payout_method_json->>'method_name'), ''),
          'Por confirmar con anfitrión'
        ),
        c.payout_method_json
      INTO v_method, v_account
      FROM public.clients c
      WHERE c.id = NEW.host_id;

      INSERT INTO public.payouts (
        booking_id,
        recipient_id,
        payout_type,
        method,
        amount_usd,
        status,
        recipient_account_json
      ) VALUES (
        NEW.id,
        NEW.host_id,
        'host_settlement',
        COALESCE(v_method, 'Por confirmar con anfitrión'),
        COALESCE(NEW.host_net_payout_usd, 0),
        'pending',
        v_account
      );

      INSERT INTO public.notifications (
        user_id,
        type,
        title,
        body,
        link_url
      ) VALUES (
        NEW.host_id,
        'payout_pending',
        'Orden de pago generada (' || NEW.booking_code || ')',
        'Tu viaje finalizó con éxito. Se creó la orden de liquidación pendiente por $'
          || COALESCE(NEW.host_net_payout_usd, 0)::text
          || ' USD para que Finanzas procese tu pago.',
        '/perfil?tab=datos'
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
