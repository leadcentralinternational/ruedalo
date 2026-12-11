'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import {
  calculateHostEarnings,
  type VehicleCategory,
} from '@/lib/rental-logic';

type HostCategory = Exclude<VehicleCategory, 'Todos' | 'Aeropuerto'>;

const PRESET_RATES: Record<HostCategory, number> = {
  Sedán: 65,
  SUV: 85,
  '4x4': 115,
  Eléctricos: 110,
  Deportivos: 130,
};

export default function HostSection() {
  const [category, setCategory] = useState<HostCategory>('SUV');
  const [dailyRate, setDailyRate] = useState<number>(PRESET_RATES.SUV);
  const [daysPerMonth, setDaysPerMonth] = useState<number>(12);

  const earnings = calculateHostEarnings({
    dailyRate,
    daysPerMonth,
  });

  const handleCategoryPick = (nextCategory: HostCategory) => {
    setCategory(nextCategory);
    setDailyRate(PRESET_RATES[nextCategory]);
  };

  const publishHref = `/publicar?categoria=${encodeURIComponent(
    category
  )}&tarifa=${dailyRate}`;

  return (
    <section id="anfitriones" className="bg-white py-16 sm:py-20">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left: Interactive calculator controls */}
          <div className="lg:col-span-6 flex flex-col justify-between">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36] text-balance">
                Pon tu carro a generar ingresos cuando no lo usas
              </h2>
              <p className="mt-3 text-base text-[#64748B] leading-relaxed">
                Tú decides la tarifa y el calendario disponible. Recibes el 80%
                neto de cada alquiler mientras RUEDALO gestiona la verificación,
                cobros y custodia de garantía.
              </p>

              {/* Vehicle type selector */}
              <div className="mt-7">
                <span className="block text-xs font-semibold text-[#0F1E36]">
                  Tipo de vehículo
                </span>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {(Object.keys(PRESET_RATES) as HostCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleCategoryPick(cat)}
                      aria-pressed={category === cat}
                      className={`min-h-[40px] px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        category === cat
                          ? 'bg-[#0F1E36] text-white border-[#0F1E36]'
                          : 'bg-white text-[#64748B] border-[#CBD5E1] hover:text-[#0F1E36] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sliders */}
              <div className="mt-7 space-y-6">
                <div>
                  <div className="flex items-center justify-between text-sm">
                    <label
                      htmlFor="host-days-slider"
                      className="font-medium text-[#0F1E36]"
                    >
                      Días alquilados al mes
                    </label>
                    <span className="font-display font-bold text-[#2B4C7E] tabular-nums">
                      {daysPerMonth} {daysPerMonth === 1 ? 'día' : 'días'}
                    </span>
                  </div>
                  <input
                    id="host-days-slider"
                    type="range"
                    min={1}
                    max={25}
                    value={daysPerMonth}
                    onChange={(e) => setDaysPerMonth(Number(e.target.value))}
                    className="mt-2.5 w-full accent-[#00B4D8] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-sm">
                    <label
                      htmlFor="host-rate-slider"
                      className="font-medium text-[#0F1E36]"
                    >
                      Tu tarifa diaria estimada
                    </label>
                    <span className="font-display font-bold text-[#2B4C7E] tabular-nums">
                      ${dailyRate} / día
                    </span>
                  </div>
                  <input
                    id="host-rate-slider"
                    type="range"
                    min={30}
                    max={180}
                    step={5}
                    value={dailyRate}
                    onChange={(e) => setDailyRate(Number(e.target.value))}
                    className="mt-2.5 w-full accent-[#00B4D8] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <p className="mt-6 text-xs text-[#64748B]">
              Requisitos: título o registro vigente, seguro obligatorio y fotos
              actuales del vehículo.
            </p>
          </div>

          {/* Right: Earnings projection card */}
          <div className="lg:col-span-6 bg-[#0F1E36] text-white rounded-2xl p-7 sm:p-9 flex flex-col justify-between">
            <div>
              <p className="text-sm text-white/75">
                Ganancia neta estimada para ti (80%)
              </p>
              <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                <span
                  data-testid="host-net-monthly"
                  className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white"
                >
                  ${earnings.netMonthly.toLocaleString('es-VE')}
                </span>
                <span className="text-sm text-white/70">/ mes</span>
              </div>

              <div className="mt-6 pt-6 border-t border-white/15 space-y-3 text-sm tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-white/75">
                    Facturación bruta ({daysPerMonth} días × ${dailyRate})
                  </span>
                  <span className="font-medium text-white">
                    ${earnings.grossMonthly.toLocaleString('es-VE')}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/75">
                    Gestión y protección RUEDALO (20%)
                  </span>
                  <span className="text-white/80">
                    -${earnings.platformFeeMonthly.toLocaleString('es-VE')}
                  </span>
                </div>
                <div className="pt-3 border-t border-white/15 flex items-center justify-between">
                  <span className="text-white/85 font-medium">
                    Proyección anual estimada
                  </span>
                  <span
                    data-testid="host-net-annual"
                    className="font-display text-lg font-bold text-[#00B4D8]"
                  >
                    ${earnings.netAnnual.toLocaleString('es-VE')} / año
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <Link
                href={publishHref}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#22C3E3] text-[#0F1E36] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <span>Publicar mi carro ahora</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
