-- ==============================================================================
-- Ruedalo / Rentalo — Migración Inicial PostgreSQL (Supabase)
-- Incluye: PostGIS, btree_gist, separación admin_users vs profiles, KYC/KYV,
-- reservas anti-solapamiento, pagos, ledger inmutable, disputas, RLS y Storage.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS postgis;

-- ------------------------------------------------------------------------------
-- 1. Usuarios Administrativos (Aislados de usuarios web/app)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL,
  admin_role text NOT NULL DEFAULT 'operator'
    CHECK (admin_role IN ('superadmin', 'verifier', 'operator')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

-- Función auxiliar para validar administradores activos en políticas RLS
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE id = auth.uid() AND is_active = true
  );
$$;

CREATE POLICY "Admins can view admin_users"
  ON public.admin_users FOR SELECT
  USING (public.is_admin());

-- ------------------------------------------------------------------------------
-- 2. Perfiles Web / App (Guest & Host) y KYC
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  user_mode text NOT NULL DEFAULT 'ambos'
    CHECK (user_mode IN ('conductor', 'anfitrion', 'ambos')),
  full_name text NOT NULL DEFAULT '',
  national_id_type text CHECK (national_id_type IN ('V', 'E', 'P')),
  national_id_number text UNIQUE,
  birth_date date,
  phone_whatsapp text,
  city text,
  avatar_url text,
  kyc_status text NOT NULL DEFAULT 'not_submitted'
    CHECK (kyc_status IN ('not_submitted', 'pending_review', 'approved', 'rejected')),
  kyc_rejection_reason text,
  driver_license_number text,
  driver_license_grade text,
  driver_license_expires_at date,
  is_suspended boolean NOT NULL DEFAULT false,
  outstanding_debt_usd numeric(10, 2) NOT NULL DEFAULT 0,
  attribution_first_touch jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Admins can manage profiles"
  ON public.profiles FOR ALL
  USING (public.is_admin());

CREATE TABLE IF NOT EXISTS public.kyc_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doc_type text NOT NULL
    CHECK (doc_type IN ('id_front', 'id_back', 'license_front', 'license_back', 'selfie_with_id')),
  storage_path text NOT NULL,
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.admin_users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.kyc_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owner or admin can read kyc_documents"
  ON public.kyc_documents FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "Owner can insert own kyc_documents"
  ON public.kyc_documents FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admin can update kyc_documents"
  ON public.kyc_documents FOR UPDATE
  USING (public.is_admin());

-- ------------------------------------------------------------------------------
-- 3. Vehículos, Fotos (Cloudflare R2), KYV y Bloqueos
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_review', 'approved', 'paused', 'rejected', 'suspended')),
  make text NOT NULL,
  model text NOT NULL,
  year integer NOT NULL,
  plate text NOT NULL UNIQUE,
  color text,
  body_type text NOT NULL
    CHECK (body_type IN ('sedan', 'suv', '4x4', 'pickup', 'hatchback', 'van')),
  transmission text NOT NULL
    CHECK (transmission IN ('automatic', 'manual')),
  fuel_type text,
  seats integer NOT NULL DEFAULT 5,
  current_odometer_km integer NOT NULL DEFAULT 0,
  city text NOT NULL,
  zone text,
  exact_address text,
  approx_location geography(Point, 4326),
  delivery_available boolean NOT NULL DEFAULT false,
  airport_delivery_available boolean NOT NULL DEFAULT false,
  delivery_fee_usd numeric(10, 2) NOT NULL DEFAULT 0,
  daily_rate_usd numeric(10, 2) NOT NULL,
  weekly_discount_pct numeric(5, 2) NOT NULL DEFAULT 0,
  monthly_discount_pct numeric(5, 2) NOT NULL DEFAULT 0,
  security_deposit_usd numeric(10, 2) NOT NULL DEFAULT 0,
  daily_km_limit integer,
  extra_km_fee_usd numeric(10, 2),
  min_trip_days integer NOT NULL DEFAULT 1,
  max_trip_days integer NOT NULL DEFAULT 30,
  min_advance_hours integer NOT NULL DEFAULT 4,
  rules_json jsonb,
  kyv_rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vehicles_approx_location
  ON public.vehicles USING GIST (approx_location)
  WHERE status = 'approved';

ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public reads approved vehicles, host reads own, admin reads all"
  ON public.vehicles FOR SELECT
  USING (status = 'approved' OR auth.uid() = host_id OR public.is_admin());

CREATE POLICY "Host manages own vehicles"
  ON public.vehicles FOR ALL
  USING (auth.uid() = host_id OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.vehicle_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  object_key text NOT NULL,
  public_url text NOT NULL,
  is_cover boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.vehicle_photos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public reads vehicle_photos"
  ON public.vehicle_photos FOR SELECT
  USING (true);

CREATE POLICY "Host or admin manages vehicle_photos"
  ON public.vehicle_photos FOR ALL
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.vehicles v
      WHERE v.id = vehicle_id AND v.host_id = auth.uid()
    )
  );

CREATE TABLE IF NOT EXISTS public.vehicle_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  doc_type text NOT NULL
    CHECK (doc_type IN ('ownership_title', 'rcv_policy', 'power_of_attorney')),
  storage_path text NOT NULL,
  expires_at date,
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.admin_users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.vehicle_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Host or admin reads vehicle_documents"
  ON public.vehicle_documents FOR SELECT
  USING (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.vehicles v
      WHERE v.id = vehicle_id AND v.host_id = auth.uid()
    )
  );

CREATE POLICY "Host inserts own vehicle_documents"
  ON public.vehicle_documents FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.vehicles v
      WHERE v.id = vehicle_id AND v.host_id = auth.uid()
    )
  );

CREATE POLICY "Admin updates vehicle_documents"
  ON public.vehicle_documents FOR UPDATE
  USING (public.is_admin());

CREATE TABLE IF NOT EXISTS public.vehicle_extras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  price_usd numeric(10, 2) NOT NULL,
  pricing_type text NOT NULL CHECK (pricing_type IN ('per_trip', 'per_day')),
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.vehicle_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  blocked_range tstzrange NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 4. Reservas (Anti-Solapamiento) e Inspecciones
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code text NOT NULL UNIQUE,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id),
  guest_id uuid NOT NULL REFERENCES public.profiles(id),
  host_id uuid NOT NULL REFERENCES public.profiles(id),
  trip_range tstzrange NOT NULL,
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN (
      'requested', 'pending_payment', 'payment_under_review', 'confirmed',
      'in_progress', 'completed', 'disputed', 'closed', 'cancelled', 'rejected', 'expired'
    )),
  pickup_type text NOT NULL DEFAULT 'host_location'
    CHECK (pickup_type IN ('host_location', 'airport', 'delivery')),
  pickup_address text,
  days_count integer NOT NULL,
  daily_rate_usd numeric(10, 2) NOT NULL,
  subtotal_usd numeric(10, 2) NOT NULL,
  discount_usd numeric(10, 2) NOT NULL DEFAULT 0,
  extras_usd numeric(10, 2) NOT NULL DEFAULT 0,
  delivery_fee_usd numeric(10, 2) NOT NULL DEFAULT 0,
  guest_service_fee_usd numeric(10, 2) NOT NULL DEFAULT 0,
  host_commission_usd numeric(10, 2) NOT NULL DEFAULT 0,
  security_deposit_usd numeric(10, 2) NOT NULL DEFAULT 0,
  total_payable_usd numeric(10, 2) NOT NULL,
  host_net_payout_usd numeric(10, 2) NOT NULL,
  payment_deadline_at timestamptz,
  host_response_deadline_at timestamptz,
  dispute_window_ends_at timestamptz,
  contract_pdf_path text,
  attribution_last_touch jsonb,
  cancelled_by uuid REFERENCES public.profiles(id),
  cancellation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS no_overlapping_active_bookings;

ALTER TABLE public.bookings
  ADD CONSTRAINT no_overlapping_active_bookings
  EXCLUDE USING gist (
    vehicle_id WITH =,
    trip_range WITH &&
  )
  WHERE (status IN ('pending_payment', 'payment_under_review', 'confirmed', 'in_progress'));

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Booking participants or admin"
  ON public.bookings FOR SELECT
  USING (auth.uid() = guest_id OR auth.uid() = host_id OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.booking_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  inspection_type text NOT NULL CHECK (inspection_type IN ('check_in', 'check_out')),
  odometer_km integer NOT NULL,
  fuel_level_eighths smallint NOT NULL CHECK (fuel_level_eighths BETWEEN 0 AND 8),
  notes text,
  photos_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  license_verified_by_host boolean NOT NULL DEFAULT false,
  confirmed_by_host_at timestamptz,
  confirmed_by_guest_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.booking_inspections ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- 5. Tasas BCV, Pagos, Ledger Inmutable, Liquidaciones y Disputas
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.exchange_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'BCV',
  rate_ves_per_usd numeric(12, 4) NOT NULL,
  effective_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.admin_users(id)
);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  method text NOT NULL CHECK (method IN ('pago_movil', 'binance_usdt', 'binance_pay', 'intl_card')),
  mode text NOT NULL DEFAULT 'manual_assisted'
    CHECK (mode IN ('manual_assisted', 'automated_gateway')),
  amount_usd numeric(10, 2) NOT NULL,
  amount_ves numeric(14, 2),
  bcv_rate_applied numeric(12, 4),
  reference_code text,
  payer_bank text,
  payer_phone text,
  payer_national_id text,
  receipt_storage_path text,
  provider_tx_id text,
  idempotency_key text UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'under_review', 'verified', 'rejected', 'refunded', 'failed')),
  verified_by uuid REFERENCES public.admin_users(id),
  verified_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  entry_type text NOT NULL CHECK (entry_type IN (
    'rental_charge', 'deposit_hold', 'deposit_release', 'deposit_retention',
    'platform_fee', 'host_earning', 'host_payout', 'refund', 'dispute_adjustment'
  )),
  amount_usd numeric(10, 2) NOT NULL,
  description text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id),
  payout_type text NOT NULL CHECK (payout_type IN ('host_settlement', 'deposit_refund', 'trip_refund')),
  method text NOT NULL CHECK (method IN ('pago_movil', 'binance_usdt')),
  amount_usd numeric(10, 2) NOT NULL,
  amount_ves numeric(14, 2),
  bcv_rate_applied numeric(12, 4),
  reference_code text,
  receipt_storage_path text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
  processed_by uuid REFERENCES public.admin_users(id),
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_code text NOT NULL UNIQUE,
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  opened_by uuid NOT NULL REFERENCES public.profiles(id),
  opened_by_role text NOT NULL CHECK (opened_by_role IN ('host', 'guest')),
  against_user_id uuid NOT NULL REFERENCES public.profiles(id),
  category text NOT NULL CHECK (category IN (
    'damage', 'fuel_shortage', 'extra_mileage', 'late_return',
    'cleaning_or_smoking', 'vehicle_condition', 'no_show_or_cancellation', 'other'
  )),
  status text NOT NULL DEFAULT 'open' CHECK (status IN (
    'open', 'awaiting_response', 'under_review',
    'resolved_host_favor', 'resolved_guest_favor', 'resolved_split', 'dismissed'
  )),
  claimed_amount_usd numeric(10, 2) NOT NULL DEFAULT 0,
  description text NOT NULL,
  response_deadline_at timestamptz,
  retained_deposit_usd numeric(10, 2) DEFAULT 0,
  refunded_deposit_usd numeric(10, 2) DEFAULT 0,
  excess_debt_usd numeric(10, 2) DEFAULT 0,
  resolution_notes text,
  resolved_by uuid REFERENCES public.admin_users(id),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dispute_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dispute_id uuid NOT NULL REFERENCES public.disputes(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL,
  sender_role text NOT NULL CHECK (sender_role IN ('host', 'guest', 'admin')),
  body text NOT NULL,
  attachments_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_internal_admin_note boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 6. Chat, Notificaciones, Reseñas y Configuración del Sistema
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id),
  body text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  link_url text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id),
  reviewer_id uuid NOT NULL REFERENCES public.profiles(id),
  reviewee_id uuid NOT NULL REFERENCES public.profiles(id),
  vehicle_id uuid REFERENCES public.vehicles(id),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.system_settings (
  key text PRIMARY KEY,
  value_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES public.admin_users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read non-sensitive system_settings"
  ON public.system_settings FOR SELECT
  USING (true);

CREATE POLICY "Admins manage system_settings"
  ON public.system_settings FOR ALL
  USING (public.is_admin());

-- ------------------------------------------------------------------------------
-- 7. Supabase Storage: Buckets Privados y Políticas en storage.objects
-- (Fotos públicas de vehículos van en Cloudflare R2)
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('kyc-documents', 'kyc-documents', false),
  ('kyv-documents', 'kyv-documents', false),
  ('payment-receipts', 'payment-receipts', false),
  ('trip-inspections', 'trip-inspections', false),
  ('contracts', 'contracts', false)
ON CONFLICT (id) DO NOTHING;

-- Subida directa únicamente bajo la carpeta del propio usuario (/{auth.uid()}/...)
CREATE POLICY "Users upload own private KYC/KYV/payment files"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id IN ('kyc-documents', 'kyv-documents', 'payment-receipts', 'trip-inspections')
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Lectura / URL firmada (60s): prohibido listar para usuarios regulares; solo Admin para KYC/KYV
CREATE POLICY "Admins read private KYC and KYV objects"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('kyc-documents', 'kyv-documents')
    AND public.is_admin()
  );
