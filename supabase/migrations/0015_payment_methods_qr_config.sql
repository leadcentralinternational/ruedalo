-- ==============================================================================
-- RUEDALO - Migration 0015: Payment Methods QR Config & Provider Idempotency
-- Tarea Odoo #194 · Método de pago Binance con QR (dinámico / fallback estático)
-- ==============================================================================

-- 1. Metadatos estructurados por método de pago (QR imagen, QR payload, moneda, modo API)
ALTER TABLE public.payment_methods
  ADD COLUMN IF NOT EXISTS config_json jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.payment_methods.config_json IS
  'Configuración extendida por método de pago (ej. Binance Pay: qr_image_url, qr_payload, currency, prefer_dynamic_api).';

-- 2. Idempotencia para conciliación automática futura (webhook Binance Pay / pasarelas)
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_tx_id_unique
  ON public.payments (provider_tx_id)
  WHERE provider_tx_id IS NOT NULL;
