-- Permisos de esquema y lectura para roles de Supabase (anon / authenticated)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON public.system_settings TO anon, authenticated;
GRANT SELECT ON public.vehicles, public.vehicle_photos, public.vehicle_extras, public.vehicle_blocks TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.profiles, public.kyc_documents, public.vehicle_documents TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.bookings, public.booking_inspections, public.payments, public.disputes, public.dispute_messages, public.messages, public.notifications, public.reviews TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;
