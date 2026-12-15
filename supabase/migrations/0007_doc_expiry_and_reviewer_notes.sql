-- 0007_doc_expiry_and_reviewer_notes.sql
-- Agrega fecha de vencimiento y nota de revisión por documento,
-- y función atómica para detectar documentos vencidos, bloquear uso y notificar renovación.

ALTER TABLE public.kyc_documents
  ADD COLUMN IF NOT EXISTS expires_at date,
  ADD COLUMN IF NOT EXISTS reviewer_note text;

ALTER TABLE public.vehicle_documents
  ADD COLUMN IF NOT EXISTS reviewer_note text;

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS national_id_expires_at date,
  ADD COLUMN IF NOT EXISTS medical_cert_expires_at date;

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
    END IF;
  END LOOP;

  RETURN v_expired;
END;
$$;

GRANT EXECUTE ON FUNCTION public.sync_expired_kyc_for_client(uuid) TO authenticated;
