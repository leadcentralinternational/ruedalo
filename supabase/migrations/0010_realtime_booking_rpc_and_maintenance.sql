-- ============================================================================
-- RUEDALO — Migración 0010: Realtime Publication, Reserva+Pago Atómico y Cron
-- ============================================================================
-- 1) Habilita supabase_realtime (con REPLICA IDENTITY FULL) en las tablas clave
--    para que notificaciones, chat, inspecciones, KYC/KYV y reservas lleguen
--    en tiempo real sin recargar la página.
-- 2) Crea RPC atómica `create_booking_with_payment(...)` con cálculo autoritativo
--    de precios, validación KYC/disponibilidad/no-autoreserva y notificación
--    inmediata al anfitrión y al conductor en una sola transacción.
-- 3) Crea RPC `run_daily_maintenance()` para sincronizar vencimientos KYC/KYV
--    y expirar reservas impagas tras 24h desde cron programado.
-- ============================================================================

-- 1. Habilitar Realtime y REPLICA IDENTITY FULL en tablas operativas
DO $$
DECLARE
  tbl text;
  realtime_tables text[] := ARRAY[
    'notifications',
    'messages',
    'bookings',
    'booking_inspections',
    'vehicles',
    'clients',
    'kyc_documents',
    'vehicle_documents',
    'payments',
    'payouts',
    'disputes'
  ];
BEGIN
  FOREACH tbl IN ARRAY realtime_tables
  LOOP
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL;', tbl);
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END
$$;

-- 2. RPC atómica: crear reserva + registrar pago + notificar a ambas partes
CREATE OR REPLACE FUNCTION public.create_booking_with_payment(
  p_vehicle_id uuid,
  p_start_date date,
  p_end_date date,
  p_protection_plan text,
  p_payment_method text,
  p_reference_code text,
  p_paid_at_date date,
  p_receipt_storage_path text,
  p_booking_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_guest_id uuid := auth.uid();
  v_client record;
  v_vehicle record;
  v_days integer;
  v_trip_range tstzrange;
  v_daily_rate numeric;
  v_base_subtotal numeric;
  v_protection_daily numeric;
  v_extras numeric;
  v_service_fee numeric;
  v_host_commission numeric;
  v_host_net numeric;
  v_deposit numeric;
  v_trip_total numeric;
  v_total_due numeric;
  v_booking_code text;
  v_booking_id uuid;
  v_payment_id uuid;
  v_method text := trim(coalesce(p_payment_method, ''));
  v_ref text := trim(coalesce(p_reference_code, ''));
  v_receipt text := trim(coalesce(p_receipt_storage_path, ''));
BEGIN
  IF v_guest_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para reservar un vehículo.';
  END IF;

  -- Revalidar posibles documentos KYC vencidos antes de permitir reservar
  PERFORM public.sync_expired_kyc_for_client(v_guest_id);

  SELECT id, full_name, kyc_status, is_suspended
  INTO v_client
  FROM public.clients
  WHERE id = v_guest_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil de cliente no encontrado.';
  END IF;

  IF v_client.is_suspended THEN
    RAISE EXCEPTION 'Tu cuenta está suspendida. Contacta a soporte.';
  END IF;

  IF v_client.kyc_status <> 'approved' THEN
    RAISE EXCEPTION 'Debes completar y aprobar tu validación de identidad (KYC) vigente antes de reservar.';
  END IF;

  SELECT id, host_id, status, make, model, daily_rate_usd, security_deposit_usd, min_trip_days, max_trip_days
  INTO v_vehicle
  FROM public.vehicles
  WHERE id = p_vehicle_id;

  IF NOT FOUND OR v_vehicle.status <> 'approved' THEN
    RAISE EXCEPTION 'El vehículo seleccionado no está disponible para alquiler.';
  END IF;

  IF v_vehicle.host_id = v_guest_id THEN
    RAISE EXCEPTION 'No puedes reservar tu propio vehículo.';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date <= p_start_date THEN
    RAISE EXCEPTION 'La fecha de devolución debe ser posterior a la fecha de retiro.';
  END IF;

  IF p_start_date < (CURRENT_DATE - INTERVAL '1 day')::date THEN
    RAISE EXCEPTION 'La fecha de retiro no puede ser anterior a hoy.';
  END IF;

  v_days := (p_end_date - p_start_date)::integer;
  IF v_days < GREATEST(1, COALESCE(v_vehicle.min_trip_days, 1)) THEN
    RAISE EXCEPTION 'La duración mínima de viaje para este vehículo es de % día(s).', COALESCE(v_vehicle.min_trip_days, 1);
  END IF;
  IF v_vehicle.max_trip_days IS NOT NULL AND v_days > v_vehicle.max_trip_days THEN
    RAISE EXCEPTION 'La duración máxima permitida para este vehículo es de % días.', v_vehicle.max_trip_days;
  END IF;

  IF length(v_method) < 2 THEN
    RAISE EXCEPTION 'Selecciona un método de pago válido.';
  END IF;
  IF length(v_ref) < 4 THEN
    RAISE EXCEPTION 'Indica un número de referencia válido.';
  END IF;
  IF length(v_receipt) < 4 THEN
    RAISE EXCEPTION 'Debes adjuntar el comprobante de pago.';
  END IF;

  -- Cálculo autoritativo en servidor (alineado a @ruedalo/domain)
  v_daily_rate := GREATEST(0, COALESCE(v_vehicle.daily_rate_usd, 0));
  v_base_subtotal := v_daily_rate * v_days;
  v_protection_daily := CASE p_protection_plan
    WHEN 'estandar' THEN 12
    WHEN 'total' THEN 22
    ELSE 0
  END;
  v_extras := v_protection_daily * v_days;
  v_service_fee := ROUND(v_base_subtotal * 0.08);
  v_host_commission := ROUND(v_base_subtotal * 0.20);
  v_host_net := v_base_subtotal - v_host_commission;
  v_deposit := GREATEST(0, COALESCE(v_vehicle.security_deposit_usd, 0));
  v_trip_total := v_base_subtotal + v_extras + v_service_fee;
  v_total_due := v_trip_total + v_deposit;

  v_booking_code := COALESCE(
    NULLIF(trim(p_booking_code), ''),
    'RDL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
  );

  v_trip_range := tstzrange(
    (p_start_date::text || ' 12:00:00+00')::timestamptz,
    (p_end_date::text || ' 12:00:00+00')::timestamptz,
    '[)'
  );

  INSERT INTO public.bookings (
    booking_code,
    vehicle_id,
    guest_id,
    host_id,
    trip_range,
    status,
    days_count,
    daily_rate_usd,
    subtotal_usd,
    extras_usd,
    guest_service_fee_usd,
    host_commission_usd,
    security_deposit_usd,
    total_payable_usd,
    host_net_payout_usd
  ) VALUES (
    v_booking_code,
    v_vehicle.id,
    v_guest_id,
    v_vehicle.host_id,
    v_trip_range,
    'payment_under_review',
    v_days,
    v_daily_rate,
    v_base_subtotal,
    v_extras,
    v_service_fee,
    v_host_commission,
    v_deposit,
    v_total_due,
    v_host_net
  )
  RETURNING id INTO v_booking_id;

  INSERT INTO public.payments (
    booking_id,
    user_id,
    method,
    mode,
    amount_usd,
    reference_code,
    paid_at_date,
    receipt_storage_path,
    terms_accepted_at,
    status
  ) VALUES (
    v_booking_id,
    v_guest_id,
    v_method,
    'manual_assisted',
    v_total_due,
    v_ref,
    COALESCE(p_paid_at_date, CURRENT_DATE),
    v_receipt,
    now(),
    'under_review'
  )
  RETURNING id INTO v_payment_id;

  -- Notificación en tiempo real para el anfitrión
  INSERT INTO public.notifications (user_id, type, title, body, link_url)
  VALUES (
    v_vehicle.host_id,
    'booking_requested',
    'Nueva solicitud de alquiler (' || v_booking_code || ')',
    coalesce(v_client.full_name, 'Un conductor verificado') || ' solicitó tu ' ||
      v_vehicle.make || ' ' || v_vehicle.model || ' por ' || v_days ||
      ' día(s). El pago está en validación por RUEDALO (máx. 6h hábiles).',
    '/mis-viajes'
  );

  -- Notificación de confirmación de envío para el conductor
  INSERT INTO public.notifications (user_id, type, title, body, link_url)
  VALUES (
    v_guest_id,
    'payment_submitted',
    'Comprobante recibido (' || v_booking_code || ')',
    'Recibimos tu pago por $' || v_total_due || ' USD (' || v_method ||
      '). Un administrador lo verificará en un máximo de 6 horas hábiles.',
    '/mis-viajes'
  );

  RETURN jsonb_build_object(
    'booking_id', v_booking_id,
    'booking_code', v_booking_code,
    'payment_id', v_payment_id,
    'days_count', v_days,
    'daily_rate_usd', v_daily_rate,
    'subtotal_usd', v_base_subtotal,
    'extras_usd', v_extras,
    'guest_service_fee_usd', v_service_fee,
    'security_deposit_usd', v_deposit,
    'trip_total_usd', v_trip_total,
    'total_payable_usd', v_total_due
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking_with_payment(
  uuid, date, date, text, text, text, date, text, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_booking_with_payment(
  uuid, date, date, text, text, text, date, text, text
) TO authenticated;

-- 3. RPC de mantenimiento diario (vencimientos KYC, KYV y reservas impagas)
CREATE OR REPLACE FUNCTION public.run_daily_maintenance()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_client_rec record;
  v_kyc_count integer := 0;
  v_veh_rec record;
  v_kyv_count integer := 0;
  v_bk_rec record;
  v_bk_count integer := 0;
BEGIN
  -- 3.1 Clientes con algún documento KYC aprobado ya vencido
  FOR v_client_rec IN
    SELECT DISTINCT d.user_id
    FROM public.kyc_documents d
    WHERE d.status = 'approved'
      AND d.expires_at IS NOT NULL
      AND d.expires_at < CURRENT_DATE
  LOOP
    PERFORM public.sync_expired_kyc_for_client(v_client_rec.user_id);
    v_kyc_count := v_kyc_count + 1;
  END LOOP;

  -- 3.2 Documentos KYV vencidos -> marcar rechazados, pausar vehículo y notificar anfitrión
  FOR v_veh_rec IN
    SELECT DISTINCT v.id AS vehicle_id, v.host_id, v.make, v.model, v.plate, vd.id AS doc_id, vd.doc_type
    FROM public.vehicle_documents vd
    JOIN public.vehicles v ON v.id = vd.vehicle_id
    WHERE vd.status = 'approved'
      AND vd.expires_at IS NOT NULL
      AND vd.expires_at < CURRENT_DATE
  LOOP
    UPDATE public.vehicle_documents
    SET status = 'rejected',
        reviewer_note = 'Documento vencido. Sube una versión vigente para reactivar el vehículo.'
    WHERE id = v_veh_rec.doc_id;

    UPDATE public.vehicles
    SET status = CASE WHEN status = 'approved' THEN 'paused' ELSE status END,
        kyv_rejection_reason = 'Documento vehicular vencido: requiere renovación.',
        updated_at = now()
    WHERE id = v_veh_rec.vehicle_id;

    INSERT INTO public.notifications (user_id, type, title, body, link_url)
    VALUES (
      v_veh_rec.host_id,
      'kyv_expired',
      'Documento vencido en ' || v_veh_rec.make || ' ' || v_veh_rec.model,
      'Un documento de tu vehículo placa ' || v_veh_rec.plate ||
        ' venció y la publicación fue pausada. Renuévalo en Validación de carros.',
      '/perfil?tab=carros'
    );

    v_kyv_count := v_kyv_count + 1;
  END LOOP;

  -- 3.3 Reservas sin pago enviado tras 24 horas -> expirar
  FOR v_bk_rec IN
    SELECT b.id, b.booking_code, b.guest_id
    FROM public.bookings b
    WHERE b.status IN ('requested', 'pending_payment')
      AND b.created_at < now() - INTERVAL '24 hours'
      AND NOT EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.booking_id = b.id
          AND p.status IN ('under_review', 'verified')
      )
  LOOP
    UPDATE public.bookings
    SET status = 'expired',
        cancellation_reason = 'Expirada automáticamente por falta de comprobante tras 24h.',
        updated_at = now()
    WHERE id = v_bk_rec.id;

    INSERT INTO public.notifications (user_id, type, title, body, link_url)
    VALUES (
      v_bk_rec.guest_id,
      'booking_expired',
      'Reserva expirada (' || v_bk_rec.booking_code || ')',
      'Tu solicitud expiró tras 24 horas sin registrar comprobante de pago.',
      '/mis-viajes'
    );

    v_bk_count := v_bk_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'expired_kyc_clients', v_kyc_count,
    'expired_kyv_documents', v_kyv_count,
    'expired_bookings', v_bk_count,
    'ran_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.run_daily_maintenance() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_daily_maintenance() TO service_role;
