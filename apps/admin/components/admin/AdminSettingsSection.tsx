'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import {
  DEFAULT_PLATFORM_SETTINGS,
  validatePlatformSettings,
  type PlatformSettings,
} from '@/lib/admin-logic';
import { POPULAR_CITIES } from '@/lib/catalog';
import type { PaymentMethod } from '@/lib/rental-logic';

interface AdminSettingsSectionProps {
  settings: PlatformSettings;
  onSaveSettings: (next: PlatformSettings) => void;
  onResetSettings: () => void;
}

const ALL_PAYMENT_METHODS: PaymentMethod[] = [
  'Tarjeta',
  'Stripe',
  'Zelle',
  'Binance Pay',
  'Pago Móvil',
];

export default function AdminSettingsSection({
  settings,
  onSaveSettings,
  onResetSettings,
}: AdminSettingsSectionProps) {
  const [draft, setDraft] = useState<PlatformSettings>(settings);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const toggleCity = (city: string) => {
    setDraft((prev) => {
      const exists = prev.enabledCities.includes(city);
      return {
        ...prev,
        enabledCities: exists
          ? prev.enabledCities.filter((c) => c !== city)
          : [...prev.enabledCities, city],
      };
    });
    setSavedNotice(null);
  };

  const togglePayment = (method: PaymentMethod) => {
    setDraft((prev) => {
      const exists = prev.enabledPayments.includes(method);
      return {
        ...prev,
        enabledPayments: exists
          ? prev.enabledPayments.filter((m) => m !== method)
          : [...prev.enabledPayments, method],
      };
    });
    setSavedNotice(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validatePlatformSettings(draft);
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      setSavedNotice(null);
      return;
    }
    setErrors({});
    onSaveSettings(draft);
    setSavedNotice('Configuración guardada y aplicada a la operación.');
  };

  const handleReset = () => {
    setDraft(DEFAULT_PLATFORM_SETTINGS);
    setErrors({});
    onResetSettings();
    setSavedNotice('Valores predeterminados restablecidos.');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F1E36] text-balance">
          Configuración de plataforma
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Reglas de reparto para anfitriones, tarifas de servicio, plazas activas y métodos de pago aceptados.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        {/* Economics & Fees */}
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F1E36]">
              Esquema de comisiones y custodia
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Afecta el cálculo de nuevas reservas manuales y proyecciones de liquidación.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="set-host-share"
                className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
              >
                Participación anfitrión (%)
              </label>
              <input
                id="set-host-share"
                type="number"
                min={50}
                max={95}
                value={draft.hostSharePercent}
                onChange={(e) => {
                  setDraft((prev) => ({
                    ...prev,
                    hostSharePercent: Number(e.target.value),
                  }));
                  setSavedNotice(null);
                }}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] font-mono text-sm tabular-nums text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
              />
              {errors.hostSharePercent && (
                <p className="mt-1 text-xs text-[#B91C1C]">
                  {errors.hostSharePercent}
                </p>
              )}
              <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                Comisión plataforma: {Math.max(0, 100 - draft.hostSharePercent)}%
              </p>
            </div>

            <div>
              <label
                htmlFor="set-service-fee"
                className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
              >
                Tarifa de servicio conductor (%)
              </label>
              <input
                id="set-service-fee"
                type="number"
                min={0}
                max={25}
                value={draft.driverServiceFeePercent}
                onChange={(e) => {
                  setDraft((prev) => ({
                    ...prev,
                    driverServiceFeePercent: Number(e.target.value),
                  }));
                  setSavedNotice(null);
                }}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] font-mono text-sm tabular-nums text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
              />
              {errors.driverServiceFeePercent && (
                <p className="mt-1 text-xs text-[#B91C1C]">
                  {errors.driverServiceFeePercent}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="set-escrow-hours"
                className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
              >
                Liberación de depósito (horas)
              </label>
              <input
                id="set-escrow-hours"
                type="number"
                min={1}
                max={168}
                value={draft.escrowReleaseHours}
                onChange={(e) => {
                  setDraft((prev) => ({
                    ...prev,
                    escrowReleaseHours: Number(e.target.value),
                  }));
                  setSavedNotice(null);
                }}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] font-mono text-sm tabular-nums text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
              />
              {errors.escrowReleaseHours && (
                <p className="mt-1 text-xs text-[#B91C1C]">
                  {errors.escrowReleaseHours}
                </p>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-[#0F1E36] cursor-pointer pt-2 border-t border-[#E2E8F0]">
            <input
              type="checkbox"
              checked={draft.autoApproveVerifiedHosts}
              onChange={(e) => {
                setDraft((prev) => ({
                  ...prev,
                  autoApproveVerifiedHosts: e.target.checked,
                }));
                setSavedNotice(null);
              }}
              className="w-4 h-4 accent-[#0F1E36]"
            />
            <span>
              Publicar automáticamente vehículos nuevos de anfitriones con KYC aprobado
            </span>
          </label>
        </section>

        {/* Active Cities & Payment Methods */}
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F1E36]">
                Destinos operativos activos
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Ciudades habilitadas para búsqueda y entregas
              </p>
            </div>
            <div className="space-y-2">
              {POPULAR_CITIES.map((city) => (
                <label
                  key={city}
                  className="flex items-center gap-2.5 text-sm text-[#0F1E36] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={draft.enabledCities.includes(city)}
                    onChange={() => toggleCity(city)}
                    className="w-4 h-4 accent-[#0F1E36]"
                  />
                  <span>{city}</span>
                </label>
              ))}
            </div>
            {errors.enabledCities && (
              <p className="text-xs text-[#B91C1C]">{errors.enabledCities}</p>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#0F1E36]">
                Métodos de pago habilitados
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Medios aceptados en checkout, Finanzas y cuentas de cobro de anfitriones
              </p>
            </div>
            <div className="space-y-2">
              {ALL_PAYMENT_METHODS.map((method) => (
                <label
                  key={method}
                  className="flex items-center gap-2.5 text-sm text-[#0F1E36] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={draft.enabledPayments.includes(method)}
                    onChange={() => togglePayment(method)}
                    className="w-4 h-4 accent-[#0F1E36]"
                  />
                  <span>
                    {method}
                    {method === 'Binance Pay' && (
                      <span className="ml-1.5 text-[11px] text-[#64748B]">
                        (QR configurable en Finanzas → Métodos de pago)
                      </span>
                    )}
                    {method === 'Stripe' && (
                      <span className="ml-1.5 text-[11px] text-[#64748B]">
                        (Embedded Checkout · pago automático con tarjeta)
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </div>
            {errors.enabledPayments && (
              <p className="text-xs text-[#B91C1C]">{errors.enabledPayments}</p>
            )}
          </div>
        </section>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-h-[20px]">
            {savedNotice && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{savedNotice}</span>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white text-xs font-medium text-[#0F1E36] hover:bg-[#F8FAFC] inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
              <span>Restablecer</span>
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-5 py-2 rounded-lg bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-xs font-semibold transition-colors"
            >
              Guardar cambios
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
