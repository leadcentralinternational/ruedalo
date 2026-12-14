-- ==============================================================================
-- Ciclo completo de alquiler:
-- 1. Métodos de pago dinámicos configurables por Admin (payment_methods)
-- 2. Restricción de disponibilidad con +2 días de seguridad tras cada reserva
-- 3. RLS para payments, booking_inspections, messages y storage privado
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  fields_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public reads active payment_methods" ON public.payment_methods;
CREATE POLICY "Public reads active payment_methods"
  ON public.payment_methods FOR SELECT
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage payment_methods" ON public.payment_methods;
CREATE POLICY "Admins manage payment_methods"
  ON public.payment_methods FOR ALL
  USING (public.is_admin());

GRANT SELECT ON public.payment_methods TO anon, authenticated;
GRANT ALL ON public.payment_methods TO service_role;

-- Buffer de +2 días (48h) de seguridad tras el fin de la reserva en bookings
CREATE OR REPLACE FUNCTION public.booking_buffered_range(r tstzrange)
RETURNS tstzrange
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT tstzrange(lower(r), upper(r) + interval '48 hours', '[)');
$$;

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS no_overlapping_active_bookings;

ALTER TABLE public.bookings
  ADD CONSTRAINT no_overlapping_active_bookings
  EXCLUDE USING gist (
    vehicle_id WITH =,
    public.booking_buffered_range(trip_range) WITH &&
  )
  WHERE (status IN ('pending_payment', 'payment_under_review', 'confirmed', 'in_progress'));

-- Permitir métodos de pago dinámicos configurados por el Admin en payments.method
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_method_check;

-- Columna para fecha declarada del pago por el cliente y términos aceptados
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS paid_at_date date,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

-- RLS para payments
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own payments or admin" ON public.payments;
CREATE POLICY "Users read own payments or admin"
  ON public.payments FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Users insert own payments" ON public.payments;
CREATE POLICY "Users insert own payments"
  ON public.payments FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins update payments" ON public.payments;
CREATE POLICY "Admins update payments"
  ON public.payments FOR UPDATE
  USING (public.is_admin());

-- RLS para booking_inspections (participantes de la reserva o admin)
DROP POLICY IF EXISTS "Participants read booking_inspections" ON public.booking_inspections;
CREATE POLICY "Participants read booking_inspections"
  ON public.booking_inspections FOR SELECT
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Participants insert booking_inspections" ON public.booking_inspections;
CREATE POLICY "Participants insert booking_inspections"
  ON public.booking_inspections FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Participants update booking_inspections" ON public.booking_inspections;
CREATE POLICY "Participants update booking_inspections"
  ON public.booking_inspections FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
    )
  );

-- RLS para messages (Chat por reserva entre Guest y Host)
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Booking participants read messages" ON public.messages;
CREATE POLICY "Booking participants read messages"
  ON public.messages FOR SELECT
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Booking participants insert messages" ON public.messages;
CREATE POLICY "Booking participants insert messages"
  ON public.messages FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id AND EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (b.guest_id = auth.uid() OR b.host_id = auth.uid())
    )
  );

-- Permitir a Guest y Host actualizar estado de su reserva (en check-in / check-out)
DROP POLICY IF EXISTS "Participants update booking lifecycle" ON public.bookings;
CREATE POLICY "Participants update booking lifecycle"
  ON public.bookings FOR UPDATE
  USING (auth.uid() = guest_id OR auth.uid() = host_id OR public.is_admin());

-- Lectura de comprobantes e inspecciones por participantes o admin en storage.objects
DROP POLICY IF EXISTS "Participants read own receipts and inspections" ON storage.objects;
CREATE POLICY "Participants read own receipts and inspections"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('payment-receipts', 'trip-inspections')
    AND (auth.uid()::text = (storage.foldername(name))[1] OR public.is_admin())
  );
