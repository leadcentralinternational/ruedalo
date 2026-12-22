-- ==============================================================================
-- RUEDALO - Migration 0014: Two-Stage KYC Verification
-- Nivel 1 (Identidad): Cédula/Pasaporte + Selfie en vivo con cámara -> habilita publicar carros
-- Nivel 2 (Conducción): Licencia vigente (frente y reverso imagen) + Certificado médico vial -> habilita alquilar
-- Tarea Odoo #192 · Fecha: 2026-12-22
-- ==============================================================================

-- 1. Separar estados de validación en public.clients (manteniendo kyc_status como agregado retrocompatible)
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS identity_status text NOT NULL DEFAULT 'not_submitted'
    CHECK (identity_status IN ('not_submitted', 'pending_review', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS identity_rejection_reason text,
  ADD COLUMN IF NOT EXISTS driving_status text NOT NULL DEFAULT 'not_submitted'
    CHECK (driving_status IN ('not_submitted', 'pending_review', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS driving_rejection_reason text,
  ADD COLUMN IF NOT EXISTS medical_cert_number text;

-- Backfill seguro para cualquier cliente existente
UPDATE public.clients
SET
  identity_status = CASE WHEN identity_status = 'not_submitted' THEN kyc_status ELSE identity_status END,
  driving_status = CASE WHEN driving_status = 'not_submitted' THEN kyc_status ELSE driving_status END
WHERE kyc_status <> 'not_submitted';

CREATE INDEX IF NOT EXISTS idx_clients_identity_status ON public.clients(identity_status);
CREATE INDEX IF NOT EXISTS idx_clients_driving_status ON public.clients(driving_status);

-- 2. Ampliar public.kyc_documents: nuevo doc_type 'medical_cert' y metadatos de captura en vivo
ALTER TABLE public.kyc_documents
  ADD COLUMN IF NOT EXISTS metadata_json jsonb;

COMMENT ON COLUMN public.kyc_documents.metadata_json IS
  'Metadatos de captura (ej. selfie en vivo: captured_at_iso, captured_at_local, timezone, capture_source, camera_label, resolution, user_agent).';

DO $$
DECLARE
  v_con text;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.kyc_documents'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%doc_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.kyc_documents DROP CONSTRAINT %I', v_con);
  END LOOP;
END $$;

ALTER TABLE public.kyc_documents
  ADD CONSTRAINT kyc_documents_doc_type_check
  CHECK (doc_type IN ('id_front', 'id_back', 'license_front', 'license_back', 'selfie_with_id', 'medical_cert'));

-- 3. Trigger anti-escalación en public.clients (protege identity_status, driving_status y kyc_status)
CREATE OR REPLACE FUNCTION public.guard_client_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', true) = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
     OR NEW.outstanding_debt_usd IS DISTINCT FROM OLD.outstanding_debt_usd THEN
    RAISE EXCEPTION 'No autorizado para modificar columnas administrativas de cliente';
  END IF;

  IF NEW.identity_status IS DISTINCT FROM OLD.identity_status THEN
    IF NOT (OLD.identity_status IN ('not_submitted', 'rejected') AND NEW.identity_status = 'pending_review') THEN
      RAISE EXCEPTION 'Transición de identity_status no permitida para clientes';
    END IF;
  END IF;

  IF NEW.driving_status IS DISTINCT FROM OLD.driving_status THEN
    IF NOT (OLD.driving_status IN ('not_submitted', 'rejected') AND NEW.driving_status = 'pending_review') THEN
      RAISE EXCEPTION 'Transición de driving_status no permitida para clientes';
    END IF;
  END IF;

  IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status THEN
    IF NOT (OLD.kyc_status IN ('not_submitted', 'rejected') AND NEW.kyc_status = 'pending_review') THEN
      RAISE EXCEPTION 'Transición de kyc_status no permitida para clientes';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Guard backend para publicación de vehículos (exige Nivel 1: identity_status = 'approved', NO Nivel 2)
CREATE OR REPLACE FUNCTION public.guard_vehicle_host_identity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_client record;
BEGIN
  IF current_setting('role', true) = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  SELECT identity_status, is_suspended
  INTO v_client
  FROM public.clients
  WHERE id = NEW.host_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil de anfitrión no encontrado.';
  END IF;

  IF v_client.is_suspended THEN
    RAISE EXCEPTION 'Tu cuenta está suspendida. Contacta a soporte.';
  END IF;

  IF v_client.identity_status <> 'approved' THEN
    RAISE EXCEPTION 'Debes aprobar tu Validación de Identidad (Nivel 1: Cédula + Selfie en vivo) antes de publicar un vehículo.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_vehicle_host_identity ON public.vehicles;
CREATE TRIGGER trg_guard_vehicle_host_identity
  BEFORE INSERT ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.guard_vehicle_host_identity();

-- 5. Actualizar sync_expired_kyc_for_client para evaluar Nivel 1 y Nivel 2 de forma independiente
CREATE OR REPLACE FUNCTION public.sync_expired_kyc_for_client(p_client_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doc record;
  v_expired jsonb := '[]'::jsonb;
  v_label text;
  v_is_l1 boolean;
  v_l1_approved int := 0;
  v_l1_rejected int := 0;
  v_l1_pending int := 0;
  v_l2_approved int := 0;
  v_l2_rejected int := 0;
  v_l2_pending int := 0;
  v_curr_l1 text;
  v_curr_l2 text;
  v_next_l1 text;
  v_next_l2 text;
  v_next_agg text;
BEGIN
  IF current_setting('role', true) <> 'service_role'
     AND auth.uid() IS DISTINCT FROM p_client_id
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT identity_status, driving_status
  INTO v_curr_l1, v_curr_l2
  FROM public.clients
  WHERE id = p_client_id;

  IF NOT FOUND THEN
    RETURN v_expired;
  END IF;

  FOR v_doc IN
    SELECT DISTINCT ON (doc_type) id, doc_type, expires_at, status
    FROM public.kyc_documents
    WHERE user_id = p_client_id
    ORDER BY doc_type, created_at DESC
  LOOP
    v_is_l1 := v_doc.doc_type IN ('id_front', 'id_back', 'selfie_with_id');

    IF v_doc.status = 'approved' AND v_doc.expires_at IS NOT NULL AND v_doc.expires_at < current_date THEN
      v_label := CASE v_doc.doc_type
        WHEN 'id_front' THEN 'Documento de identidad (Cédula o Pasaporte)'
        WHEN 'selfie_with_id' THEN 'Selfie en vivo con documento de identidad'
        WHEN 'license_front' THEN 'Licencia de conducir vigente (Frontal)'
        WHEN 'license_back' THEN 'Licencia de conducir vigente (Reverso)'
        WHEN 'medical_cert' THEN 'Certificado médico vial vigente'
        ELSE v_doc.doc_type
      END;

      UPDATE public.kyc_documents
      SET
        status = 'rejected',
        reviewer_note = 'Documento vencido el ' || to_char(v_doc.expires_at, 'YYYY-MM-DD') || '. Sube un documento vigente.'
      WHERE id = v_doc.id;

      IF v_is_l1 THEN
        v_l1_rejected := v_l1_rejected + 1;
        UPDATE public.clients
        SET
          identity_status = 'rejected',
          identity_rejection_reason = v_label || ' vencido el ' || to_char(v_doc.expires_at, 'YYYY-MM-DD') || '. Renuévalo en Mi Perfil.',
          updated_at = now()
        WHERE id = p_client_id;
      ELSE
        v_l2_rejected := v_l2_rejected + 1;
        UPDATE public.clients
        SET
          driving_status = 'rejected',
          driving_rejection_reason = v_label || ' vencido el ' || to_char(v_doc.expires_at, 'YYYY-MM-DD') || '. Renuévalo en Mi Perfil para volver a alquilar.',
          updated_at = now()
        WHERE id = p_client_id;
      END IF;

      INSERT INTO public.notifications (user_id, type, title, body, link_url)
      VALUES (
        p_client_id,
        'kyc_expired',
        'Documento vencido — Renovación requerida',
        v_label || ' venció el ' || to_char(v_doc.expires_at, 'YYYY-MM-DD') || '. Renuévalo en Mi Perfil.',
        '/perfil?doc=' || v_doc.doc_type || '#doc-' || v_doc.doc_type
      );

      v_expired := v_expired || jsonb_build_object(
        'doc_type', v_doc.doc_type,
        'expires_at', to_char(v_doc.expires_at, 'YYYY-MM-DD')
      );
    ELSIF v_is_l1 THEN
      IF v_doc.status = 'approved' AND v_doc.doc_type IN ('id_front', 'selfie_with_id') THEN
        v_l1_approved := v_l1_approved + 1;
      ELSIF v_doc.status = 'rejected' THEN
        v_l1_rejected := v_l1_rejected + 1;
      ELSIF v_doc.status = 'pending_review' THEN
        v_l1_pending := v_l1_pending + 1;
      END IF;
    ELSE
      IF v_doc.status = 'approved' AND v_doc.doc_type IN ('license_front', 'license_back', 'medical_cert') THEN
        v_l2_approved := v_l2_approved + 1;
      ELSIF v_doc.status = 'rejected' THEN
        v_l2_rejected := v_l2_rejected + 1;
      ELSIF v_doc.status = 'pending_review' THEN
        v_l2_pending := v_l2_pending + 1;
      END IF;
    END IF;
  END LOOP;

  -- Recalcular estado Nivel 1 (requiere id_front + selfie_with_id)
  v_next_l1 := CASE
    WHEN v_l1_rejected > 0 THEN 'rejected'
    WHEN v_l1_approved >= 2 THEN 'approved'
    WHEN v_l1_pending > 0 OR v_l1_approved > 0 THEN 'pending_review'
    ELSE v_curr_l1
  END;

  -- Recalcular estado Nivel 2 (requiere license_front + license_back + medical_cert)
  v_next_l2 := CASE
    WHEN v_l2_rejected > 0 THEN 'rejected'
    WHEN v_l2_approved >= 3 THEN 'approved'
    WHEN v_l2_pending > 0 OR v_l2_approved > 0 THEN 'pending_review'
    ELSE v_curr_l2
  END;

  -- Estado agregado retrocompatible
  v_next_agg := CASE
    WHEN v_next_l1 = 'rejected' OR v_next_l2 = 'rejected' THEN 'rejected'
    WHEN v_next_l1 = 'approved' AND v_next_l2 = 'approved' THEN 'approved'
    WHEN v_next_l1 IN ('pending_review', 'approved') OR v_next_l2 IN ('pending_review', 'approved') THEN 'pending_review'
    ELSE 'not_submitted'
  END;

  UPDATE public.clients
  SET
    identity_status = v_next_l1,
    identity_rejection_reason = CASE WHEN v_next_l1 = 'approved' THEN NULL ELSE identity_rejection_reason END,
    driving_status = v_next_l2,
    driving_rejection_reason = CASE WHEN v_next_l2 = 'approved' THEN NULL ELSE driving_rejection_reason END,
    kyc_status = v_next_agg,
    kyc_rejection_reason = CASE
      WHEN v_next_l1 = 'rejected' THEN identity_rejection_reason
      WHEN v_next_l2 = 'rejected' THEN driving_rejection_reason
      ELSE NULL
    END,
    updated_at = now()
  WHERE id = p_client_id
    AND (
      identity_status IS DISTINCT FROM v_next_l1
      OR driving_status IS DISTINCT FROM v_next_l2
      OR kyc_status IS DISTINCT FROM v_next_agg
    );

  RETURN v_expired;
END;
$$;

-- 6. Actualizar create_booking_with_payment para exigir Nivel 1 + Nivel 2 (Conducción) al reservar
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

  SELECT id, full_name, identity_status, driving_status, kyc_status, is_suspended
  INTO v_client
  FROM public.clients
  WHERE id = v_guest_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil de cliente no encontrado.';
  END IF;

  IF v_client.is_suspended THEN
    RAISE EXCEPTION 'Tu cuenta está suspendida. Contacta a soporte.';
  END IF;

  IF v_client.identity_status <> 'approved' THEN
    RAISE EXCEPTION 'Debes aprobar tu Validación de Identidad (Nivel 1: Cédula + Selfie en vivo) antes de reservar.';
  END IF;

  IF v_client.driving_status <> 'approved' THEN
    RAISE EXCEPTION 'Debes aprobar tu Validación de Conducción (Nivel 2: Licencia vigente y Certificado médico vial) antes de alquilar un vehículo.';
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
  v_deposit := GREATEST(0, COALESCE(v_vehicle.security_deposit_usd, 250));
  v_trip_total := v_base_subtotal + v_extras + v_service_fee;
  v_total_due := v_trip_total + v_deposit;

  v_trip_range := tstzrange(
    (p_start_date::text || 'T10:00:00Z')::timestamptz,
    (p_end_date::text || 'T18:00:00Z')::timestamptz,
    '[)'
  );

  v_booking_code := COALESCE(
    NULLIF(trim(p_booking_code), ''),
    'RDL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  );

  INSERT INTO public.bookings (
    booking_code,
    vehicle_id,
    guest_id,
    host_id,
    trip_range,
    days_count,
    daily_rate_usd,
    subtotal_usd,
    extras_usd,
    guest_service_fee_usd,
    host_commission_usd,
    host_net_payout_usd,
    security_deposit_usd,
    total_payable_usd,
    status,
    contract_signed_at
  ) VALUES (
    v_booking_code,
    v_vehicle.id,
    v_guest_id,
    v_vehicle.host_id,
    v_trip_range,
    v_days,
    v_daily_rate,
    v_base_subtotal,
    v_extras,
    v_service_fee,
    v_host_commission,
    v_host_net,
    v_deposit,
    v_total_due,
    'payment_under_review',
    now()
  )
  RETURNING id INTO v_booking_id;

  INSERT INTO public.payments (
    booking_id,
    payer_id,
    payment_type,
    method,
    amount_usd,
    reference_code,
    paid_at_date,
    receipt_storage_path,
    status
  ) VALUES (
    v_booking_id,
    v_guest_id,
    'booking_total',
    v_method,
    v_total_due,
    v_ref,
    COALESCE(p_paid_at_date, CURRENT_DATE),
    v_receipt,
    'under_review'
  )
  RETURNING id INTO v_payment_id;

  -- Notificación al anfitrión sobre la nueva solicitud pendiente de validación de pago
  INSERT INTO public.notifications (user_id, type, title, body, link_url)
  VALUES (
    v_vehicle.host_id,
    'booking_requested',
    'Nueva solicitud de alquiler (' || v_booking_code || ')',
    COALESCE(v_client.full_name, 'Un conductor') || ' solicitó tu ' ||
      v_vehicle.make || ' ' || v_vehicle.model || ' por ' || v_days ||
      ' día(s). Finanzas validará el pago en máximo 6 horas hábiles.',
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
