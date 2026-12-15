-- 0008_vehicle_price_pending_host_and_client_names.sql
-- 1. Agrega estado 'price_pending_host' a vehicles para que el admin fije la tarifa diaria y el anfitrión acepte y publique.
-- 2. Agrega first_name, last_name y birth_date a clients para extraerlos de la validación de identidad.
-- 3. Auto-repara clients.kyc_status cuando los 3 documentos requeridos ya estén aprobados.

ALTER TABLE public.vehicles
  DROP CONSTRAINT IF EXISTS vehicles_status_check;

ALTER TABLE public.vehicles
  ADD CONSTRAINT vehicles_status_check
  CHECK (status = ANY (ARRAY['draft'::text, 'pending_review'::text, 'price_pending_host'::text, 'approved'::text, 'paused'::text, 'rejected'::text, 'suspended'::text]));

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS first_name text,
  ADD COLUMN IF NOT EXISTS last_name text,
  ADD COLUMN IF NOT EXISTS birth_date date;

-- Permitir al anfitrión actualizar estado de sus propios vehículos (aceptar precio, pausar, reactivar)
DROP POLICY IF EXISTS "Hosts update own vehicles" ON public.vehicles;
CREATE POLICY "Hosts update own vehicles"
  ON public.vehicles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = host_id)
  WITH CHECK (auth.uid() = host_id);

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
  FOR v_doc IN
    SELECT DISTINCT ON (doc_type) id, doc_type, expires_at, status
    FROM public.kyc_documents
    WHERE user_id = p_client_id
    ORDER BY doc_type, created_at DESC
  LOOP
    IF v_doc.status = 'approved' AND v_doc.expires_at IS NOT NULL AND v_doc.expires_at < current_date THEN
      v_label := CASE v_doc.doc_type
        WHEN 'id_front' THEN 'Documento de identidad'
        WHEN 'license_front' THEN 'Licencia de conducir'
        WHEN 'selfie_with_id' THEN 'Certificado médico / Selfie'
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
        '/perfil'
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

  -- Auto-reparación: si los 3 recaudos requeridos están aprobados y no hay rechazos, asegurar kyc_status = 'approved'
  IF v_rejected_count = 0 AND v_approved_count >= 3 THEN
    UPDATE public.clients
    SET kyc_status = 'approved', kyc_rejection_reason = NULL, updated_at = now()
    WHERE id = p_client_id AND kyc_status <> 'approved';
  END IF;

  RETURN v_expired;
END;
$$;

-- Reparar inmediatamente cuentas existentes con los 3 documentos aprobados
UPDATE public.clients c
SET kyc_status = 'approved', kyc_rejection_reason = NULL, updated_at = now()
WHERE c.kyc_status <> 'approved'
  AND (
    SELECT count(DISTINCT doc_type)
    FROM public.kyc_documents kd
    WHERE kd.user_id = c.id
      AND kd.doc_type IN ('id_front', 'license_front', 'selfie_with_id')
      AND kd.status = 'approved'
  ) = 3
  AND NOT EXISTS (
    SELECT 1 FROM public.kyc_documents kd2
    WHERE kd2.user_id = c.id AND kd2.status = 'rejected'
  );
