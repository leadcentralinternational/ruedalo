-- ==============================================================================
-- RLS para notifications, vehicle_photos, bookings y términos aceptados
-- ==============================================================================

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications"
  ON public.notifications FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications"
  ON public.notifications FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Authenticated or admin insert notifications" ON public.notifications;
CREATE POLICY "Authenticated or admin insert notifications"
  ON public.notifications FOR INSERT
  WITH CHECK (auth.role() = 'authenticated' OR public.is_admin());

-- Permitir al Guest autenticado crear solicitudes de reserva
DROP POLICY IF EXISTS "Guest can insert booking requests" ON public.bookings;
CREATE POLICY "Guest can insert booking requests"
  ON public.bookings FOR INSERT
  WITH CHECK (auth.uid() = guest_id);

-- Guardar aceptación de términos y condiciones en vehículos
ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

GRANT SELECT, INSERT, UPDATE ON public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.vehicles, public.vehicle_photos, public.vehicle_documents TO authenticated;
