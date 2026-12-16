-- 0009_security_rls_indexes_and_rpcs.sql
-- Hardening integral de seguridad (RLS completo, triggers anti-escalación e inmutabilidad de ledger),
-- RPCs SECURITY DEFINER para disponibilidad/contacto/placas, persistencia de descripción vehicular e índices.

-- 1. Persistencia de descripción en vehicles y método dinámico en payouts
ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS description text;

ALTER TABLE public.payouts
  DROP CONSTRAINT IF EXISTS payouts_method_check;

-- 2. Habilitar RLS en todas las tablas públicas que aún no lo tenían
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dispute_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_extras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;

-- Grants faltantes de solo lectura pública controlada
GRANT SELECT ON public.exchange_rates, public.reviews, public.vehicle_extras TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_blocks TO authenticated;

-- 3. Políticas RLS de mínimo privilegio para las 8 tablas recién blindadas
DROP POLICY IF EXISTS "Disputes participant or admin read" ON public.disputes;
CREATE POLICY "Disputes participant or admin read"
  ON public.disputes FOR SELECT
  USING (auth.uid() = opened_by OR auth.uid() = against_user_id OR public.is_admin());

DROP POLICY IF EXISTS "Disputes participant insert" ON public.disputes;
CREATE POLICY "Disputes participant insert"
  ON public.disputes FOR INSERT
  WITH CHECK (
    auth.uid() = opened_by
    AND EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Disputes admin update" ON public.disputes;
CREATE POLICY "Disputes admin update"
  ON public.disputes FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Dispute messages participant read" ON public.dispute_messages;
CREATE POLICY "Dispute messages participant read"
  ON public.dispute_messages FOR SELECT
  USING (
    public.is_admin()
    OR (
      is_internal_admin_note = false
      AND EXISTS (
        SELECT 1 FROM public.disputes d
        WHERE d.id = dispute_id AND (d.opened_by = auth.uid() OR d.against_user_id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Dispute messages participant insert" ON public.dispute_messages;
CREATE POLICY "Dispute messages participant insert"
  ON public.dispute_messages FOR INSERT
  WITH CHECK (
    public.is_admin()
    OR (
      is_internal_admin_note = false
      AND sender_id = auth.uid()
      AND sender_role IN ('host', 'guest')
      AND EXISTS (
        SELECT 1 FROM public.disputes d
        WHERE d.id = dispute_id AND (d.opened_by = auth.uid() OR d.against_user_id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Published reviews readable" ON public.reviews;
CREATE POLICY "Published reviews readable"
  ON public.reviews FOR SELECT
  USING (is_published = true OR auth.uid() = reviewer_id OR auth.uid() = reviewee_id OR public.is_admin());

DROP POLICY IF EXISTS "Participants insert own review" ON public.reviews;
CREATE POLICY "Participants insert own review"
  ON public.reviews FOR INSERT
  WITH CHECK (
    auth.uid() = reviewer_id
    AND EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND b.status IN ('completed', 'closed')
        AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Vehicle extras readable" ON public.vehicle_extras;
CREATE POLICY "Vehicle extras readable"
  ON public.vehicle_extras FOR SELECT
  USING (is_active = true OR public.is_admin() OR EXISTS (
    SELECT 1 FROM public.vehicles v WHERE v.id = vehicle_id AND v.host_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Host manages vehicle extras" ON public.vehicle_extras;
CREATE POLICY "Host manages vehicle extras"
  ON public.vehicle_extras FOR ALL
  USING (public.is_admin() OR EXISTS (
    SELECT 1 FROM public.vehicles v WHERE v.id = vehicle_id AND v.host_id = auth.uid()
  ))
  WITH CHECK (public.is_admin() OR EXISTS (
    SELECT 1 FROM public.vehicles v WHERE v.id = vehicle_id AND v.host_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Host manages vehicle blocks" ON public.vehicle_blocks;
CREATE POLICY "Host manages vehicle blocks"
  ON public.vehicle_blocks FOR ALL
  USING (public.is_admin() OR EXISTS (
    SELECT 1 FROM public.vehicles v WHERE v.id = vehicle_id AND v.host_id = auth.uid()
  ))
  WITH CHECK (public.is_admin() OR EXISTS (
    SELECT 1 FROM public.vehicles v WHERE v.id = vehicle_id AND v.host_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Exchange rates readable" ON public.exchange_rates;
CREATE POLICY "Exchange rates readable"
  ON public.exchange_rates FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admin manages exchange rates" ON public.exchange_rates;
CREATE POLICY "Admin manages exchange rates"
  ON public.exchange_rates FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Ledger readable by owner or admin" ON public.ledger_entries;
CREATE POLICY "Ledger readable by owner or admin"
  ON public.ledger_entries FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Ledger insert admin only" ON public.ledger_entries;
CREATE POLICY "Ledger insert admin only"
  ON public.ledger_entries FOR INSERT
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Payouts readable by recipient or admin" ON public.payouts;
CREATE POLICY "Payouts readable by recipient or admin"
  ON public.payouts FOR SELECT
  USING (auth.uid() = recipient_id OR public.is_admin());

DROP POLICY IF EXISTS "Admin manages payouts" ON public.payouts;
CREATE POLICY "Admin manages payouts"
  ON public.payouts FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. Corrección de políticas RLS existentes (notifications, messages, vehicles, clients, bookings)
DROP POLICY IF EXISTS "Hosts update own vehicles" ON public.vehicles;

DROP POLICY IF EXISTS "Authenticated or admin insert notifications" ON public.notifications;
CREATE POLICY "Admin or self insert notifications"
  ON public.notifications FOR INSERT
  WITH CHECK (public.is_admin() OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Participants mark messages read" ON public.messages;
CREATE POLICY "Participants mark messages read"
  ON public.messages FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Authenticated users can create own bookings" ON public.bookings;
CREATE POLICY "Authenticated users can create own bookings"
  ON public.bookings FOR INSERT
  WITH CHECK (
    auth.uid() = guest_id
    AND guest_id <> host_id
    AND status IN ('requested', 'pending_payment', 'payment_under_review')
  );

-- 5. Triggers anti-escalación de privilegios (impiden mutación de columnas críticas desde JWT de cliente)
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

  IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status THEN
    IF NOT (OLD.kyc_status IN ('not_submitted', 'rejected') AND NEW.kyc_status = 'pending_review') THEN
      RAISE EXCEPTION 'Transición de kyc_status no permitida para clientes';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_client_sensitive_columns ON public.clients;
CREATE TRIGGER trg_guard_client_sensitive_columns
  BEFORE UPDATE ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.guard_client_sensitive_columns();

CREATE OR REPLACE FUNCTION public.guard_vehicle_status_transitions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', true) = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status IN ('draft', 'rejected', 'price_pending_host') AND NEW.status = 'pending_review')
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

DROP TRIGGER IF EXISTS trg_guard_vehicle_status_transitions ON public.vehicles;
CREATE TRIGGER trg_guard_vehicle_status_transitions
  BEFORE UPDATE ON public.vehicles
  FOR EACH ROW EXECUTE FUNCTION public.guard_vehicle_status_transitions();

CREATE OR REPLACE FUNCTION public.guard_booking_participant_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('role', true) = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.daily_rate_usd IS DISTINCT FROM OLD.daily_rate_usd
     OR NEW.subtotal_usd IS DISTINCT FROM OLD.subtotal_usd
     OR NEW.total_payable_usd IS DISTINCT FROM OLD.total_payable_usd
     OR NEW.security_deposit_usd IS DISTINCT FROM OLD.security_deposit_usd
     OR NEW.host_net_payout_usd IS DISTINCT FROM OLD.host_net_payout_usd THEN
    RAISE EXCEPTION 'No autorizado para alterar montos de la reserva';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'confirmed' AND NEW.status = 'in_progress')
      OR (OLD.status = 'in_progress' AND NEW.status = 'completed')
      OR (OLD.status IN ('requested', 'pending_payment') AND NEW.status = 'cancelled')
    ) THEN
      RAISE EXCEPTION 'Transición de estado de reserva no permitida';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_booking_participant_updates ON public.bookings;
CREATE TRIGGER trg_guard_booking_participant_updates
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.guard_booking_participant_updates();

-- Inmutabilidad del ledger financiero (append-only)
CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries es inmutable (append-only)';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_ledger_mutation ON public.ledger_entries;
CREATE TRIGGER trg_prevent_ledger_mutation
  BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_mutation();

-- 6. Hardening de funciones existentes y RPCs seguras para el portal web
CREATE OR REPLACE FUNCTION public.booking_buffered_range(r tstzrange)
RETURNS tstzrange
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT tstzrange(lower(r), upper(r) + interval '48 hours', '[)');
$$;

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
  v_approved_count int := 0;
  v_rejected_count int := 0;
BEGIN
  IF current_setting('role', true) <> 'service_role'
     AND auth.uid() IS DISTINCT FROM p_client_id
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  FOR v_doc IN
    SELECT DISTINCT ON (doc_type) id, doc_type, expires_at, status
    FROM public.kyc_documents
    WHERE user_id = p_client_id
    ORDER BY doc_type, created_at DESC
  LOOP
    IF v_doc.status = 'approved' AND v_doc.expires_at IS NOT NULL AND v_doc.expires_at < current_date THEN
      v_label := CASE v_doc.doc_type
        WHEN 'id_front' THEN 'Documento de identidad (Cédula o Pasaporte)'
        WHEN 'license_front' THEN 'Licencia de conducir vigente'
        WHEN 'selfie_with_id' THEN 'Certificado médico vial y selfie biométrica'
        ELSE v_doc.doc_type
      END;

      UPDATE public.kyc_documents
      SET
        status = 'rejected',
        reviewer_note = 'Documento vencido el ' || to_char(v_doc.expires_at, 'YYYY-MM-DD') || '. Sube un documento vigente.'
      WHERE id = v_doc.id;

      UPDATE public.clients
      SET
        kyc_status = 'rejected',
        kyc_rejection_reason = v_label || ' vencido el ' || to_char(v_doc.expires_at, 'YYYY-MM-DD') || '. Renuévalo en Mi Perfil para contratar o publicar.',
        updated_at = now()
      WHERE id = p_client_id;

      INSERT INTO public.notifications (user_id, type, title, body, link_url)
      VALUES (
        p_client_id,
        'kyc_expired',
        'Documento vencido — Renovación requerida',
        v_label || ' venció el ' || to_char(v_doc.expires_at, 'YYYY-MM-DD') || '. Renuévalo en Mi Perfil para volver a contratar o publicar vehículos.',
        '/perfil?doc=' || v_doc.doc_type || '#doc-' || v_doc.doc_type
      );

      v_expired := v_expired || jsonb_build_object(
        'doc_type', v_doc.doc_type,
        'expires_at', to_char(v_doc.expires_at, 'YYYY-MM-DD')
      );
      v_rejected_count := v_rejected_count + 1;
    ELSIF v_doc.status = 'approved' AND v_doc.doc_type IN ('id_front', 'license_front', 'selfie_with_id') THEN
      v_approved_count := v_approved_count + 1;
    ELSIF v_doc.status = 'rejected' THEN
      v_rejected_count := v_rejected_count + 1;
    END IF;
  END LOOP;

  IF v_rejected_count = 0 AND v_approved_count >= 3 THEN
    UPDATE public.clients
    SET kyc_status = 'approved', kyc_rejection_reason = NULL, updated_at = now()
    WHERE id = p_client_id AND kyc_status <> 'approved';
  END IF;

  RETURN v_expired;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_expired_kyc_for_client(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_expired_kyc_for_client(uuid) TO authenticated;

-- RPC pública (sin PII) para consultar rangos ocupados (reservas activas + bloqueos del anfitrión)
CREATE OR REPLACE FUNCTION public.get_vehicle_unavailable_ranges(p_vehicle_ids uuid[] DEFAULT NULL)
RETURNS TABLE (vehicle_id uuid, start_at timestamptz, end_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.vehicle_id, lower(b.trip_range) AS start_at, upper(b.trip_range) AS end_at
  FROM public.bookings b
  WHERE b.status IN ('pending_payment', 'payment_under_review', 'confirmed', 'in_progress')
    AND (p_vehicle_ids IS NULL OR b.vehicle_id = ANY(p_vehicle_ids))
  UNION ALL
  SELECT vb.vehicle_id, lower(vb.blocked_range) AS start_at, upper(vb.blocked_range) AS end_at
  FROM public.vehicle_blocks vb
  WHERE p_vehicle_ids IS NULL OR vb.vehicle_id = ANY(p_vehicle_ids);
$$;

REVOKE ALL ON FUNCTION public.get_vehicle_unavailable_ranges(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_vehicle_unavailable_ranges(uuid[]) TO anon, authenticated;

-- RPC segura para revelar contacto de la contraparte únicamente tras pago confirmado
CREATE OR REPLACE FUNCTION public.get_booking_counterpart_contact(p_booking_id uuid)
RETURNS TABLE (full_name text, phone_whatsapp text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking record;
  v_other_id uuid;
BEGIN
  SELECT guest_id, host_id, status
  INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF auth.uid() IS DISTINCT FROM v_booking.guest_id
     AND auth.uid() IS DISTINCT FROM v_booking.host_id
     AND NOT public.is_admin() THEN
    RETURN;
  END IF;

  IF v_booking.status NOT IN ('confirmed', 'in_progress', 'completed', 'closed', 'disputed') THEN
    RETURN;
  END IF;

  v_other_id := CASE WHEN auth.uid() = v_booking.guest_id THEN v_booking.host_id ELSE v_booking.guest_id END;

  RETURN QUERY
  SELECT c.full_name, c.phone_whatsapp
  FROM public.clients c
  WHERE c.id = v_other_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_booking_counterpart_contact(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_booking_counterpart_contact(uuid) TO authenticated;

-- RPC para verificar unicidad de placa sin depender de la visibilidad RLS de vehículos no aprobados
CREATE OR REPLACE FUNCTION public.check_plate_exists(p_plate text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.vehicles
    WHERE upper(trim(plate)) = upper(trim(p_plate))
  );
$$;

REVOKE ALL ON FUNCTION public.check_plate_exists(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_plate_exists(text) TO authenticated;

-- 7. Storage RLS para contracts y lectura cruzada de trip-inspections por participantes
DROP POLICY IF EXISTS "Authenticated reads contracts" ON storage.objects;
CREATE POLICY "Authenticated reads contracts"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'contracts'
    AND (
      public.is_admin()
      OR auth.uid()::text = (storage.foldername(name))[1]
      OR EXISTS (
        SELECT 1 FROM public.bookings b
        WHERE b.contract_pdf_path = name
          AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Participants read trip inspection photos" ON storage.objects;
CREATE POLICY "Participants read trip inspection photos"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'trip-inspections'
    AND (
      public.is_admin()
      OR auth.uid()::text = (storage.foldername(name))[1]
      OR EXISTS (
        SELECT 1 FROM public.bookings b
        WHERE b.booking_code = (storage.foldername(name))[2]
          AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
      )
    )
  );

-- 8. Índices B-tree para FKs y filtros frecuentes
CREATE INDEX IF NOT EXISTS idx_vehicles_host_id ON public.vehicles(host_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_status_city ON public.vehicles(status, city);
CREATE INDEX IF NOT EXISTS idx_vehicle_photos_vehicle_sort ON public.vehicle_photos(vehicle_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_vehicle_docs_vehicle_type_created ON public.vehicle_documents(vehicle_id, doc_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vehicle_extras_vehicle_id ON public.vehicle_extras(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_blocks_vehicle_id ON public.vehicle_blocks(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_kyc_docs_user_type_created ON public.kyc_documents(user_id, doc_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_clients_kyc_status ON public.clients(kyc_status);
CREATE INDEX IF NOT EXISTS idx_bookings_guest_id ON public.bookings(guest_id);
CREATE INDEX IF NOT EXISTS idx_bookings_host_id ON public.bookings(host_id);
CREATE INDEX IF NOT EXISTS idx_bookings_vehicle_id ON public.bookings(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status_created ON public.bookings(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inspections_booking_id ON public.booking_inspections(booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON public.payments(booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON public.payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments(status);
CREATE INDEX IF NOT EXISTS idx_ledger_booking_id ON public.ledger_entries(booking_id);
CREATE INDEX IF NOT EXISTS idx_ledger_user_id ON public.ledger_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_payouts_booking_id ON public.payouts(booking_id);
CREATE INDEX IF NOT EXISTS idx_payouts_recipient_id ON public.payouts(recipient_id);
CREATE INDEX IF NOT EXISTS idx_disputes_booking_id ON public.disputes(booking_id);
CREATE INDEX IF NOT EXISTS idx_dispute_messages_dispute_created ON public.dispute_messages(dispute_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_booking_created ON public.messages(booking_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, read_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_vehicle_id ON public.reviews(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_reviews_booking_id ON public.reviews(booking_id);
