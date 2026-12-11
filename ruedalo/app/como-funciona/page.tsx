import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import HowItWorksSection from '@/components/HowItWorksSection';
import FaqAccordion from '@/components/FaqAccordion';
import { PROTECTION_PLANS, type ProtectionPlanId } from '@/lib/rental-logic';

const PLAN_DETAILS: Record<ProtectionPlanId, string[]> = {
  basica: [
    'Responsabilidad civil básica incluida',
    'Asistencia vial y grúa 24/7',
    'Custodia del pago y depósito por RUEDALO',
  ],
  estandar: [
    'Todo lo incluido en Básica',
    'Deducible reducido por daños accidentales',
    'Atención prioritaria en carretera',
  ],
  total: [
    'Cero deducible en incidentes cubiertos',
    'Reposición inmediata de vehículo equivalente',
    'Cobertura de parabrisas y neumáticos',
  ],
};

export default function ComoFuncionaPage() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
      <Navbar />

      <main className="flex-1">
        {/* Header */}
        <section className="bg-white py-12 sm:py-16">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
            <div className="max-w-3xl">
              <h1 className="font-display text-[clamp(2rem,3.6vw,3rem)] leading-[1.1] font-bold tracking-tight text-[#0F1E36] text-balance">
                Cómo funciona RUEDALO
              </h1>
              <p className="mt-4 text-base sm:text-lg text-[#64748B] leading-relaxed">
                Un modelo directo entre propietarios verificados y conductores,
                con pagos custodiados, inspección fotográfica y reglas claras de
                principio a fin.
              </p>
            </div>
          </div>
        </section>

        <HowItWorksSection />

        {/* Protection plans */}
        <section className="bg-white py-16">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              Planes de protección para cada viaje
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#64748B] max-w-2xl">
              Elige el nivel de respaldo directamente al reservar cualquier
              vehículo del catálogo.
            </p>

            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
              {(Object.keys(PROTECTION_PLANS) as ProtectionPlanId[]).map(
                (key) => {
                  const plan = PROTECTION_PLANS[key];
                  return (
                    <div
                      key={plan.id}
                      className="rounded-2xl border border-[#E2E8F0] p-6 flex flex-col justify-between bg-white"
                    >
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="font-display text-lg font-bold text-[#0F1E36]">
                            {plan.label}
                          </h3>
                          <span className="font-display text-base font-bold text-[#2B4C7E] tabular-nums">
                            {plan.dailyRate === 0
                              ? 'Incluida'
                              : `+$${plan.dailyRate} / día`}
                          </span>
                        </div>
                        <ul className="mt-5 space-y-2.5 text-sm text-[#64748B]">
                          {PLAN_DETAILS[key].map((item) => (
                            <li key={item} className="flex items-start gap-2.5">
                              <Check
                                className="w-4 h-4 text-[#0086A8] mt-0.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>
        </section>

        {/* FAQs */}
        <section className="bg-[#F8FAFC] border-t border-[#E2E8F0] py-16">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
              <div className="lg:col-span-4">
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F1E36]">
                  Preguntas frecuentes
                </h2>
                <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
                  Todo lo que necesitas saber sobre verificación, pagos y
                  devolución de garantía.
                </p>
                <div className="mt-6 flex flex-col sm:flex-row lg:flex-col gap-3">
                  <Link
                    href="/explorar"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <span>Explorar carros</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/publicar"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white border border-[#CBD5E1] text-[#0F1E36] text-sm font-medium hover:bg-[#F8FAFC] inline-flex items-center justify-center transition-colors"
                  >
                    Publica tu carro
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-8">
                <FaqAccordion />
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
