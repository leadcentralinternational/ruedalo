import { ShieldCheck, Lock, Clock, CreditCard } from 'lucide-react';

const STEPS = [
  {
    number: '01.',
    title: 'Elige el carro exacto',
    description:
      'Filtra por ciudad, aeropuerto o categoría y reserva el modelo real que ves en fotos, sin sorpresas de "vehículo similar".',
  },
  {
    number: '02.',
    title: 'Verificación ágil y pago en custodia',
    description:
      'Validamos licencia e identidad en menos de 24 horas. El pago se realiza a RUEDALO, nunca directo al propietario.',
  },
  {
    number: '03.',
    title: 'Retira sin filas y recupera tu depósito',
    description:
      'Al confirmar el pago recibes el punto exacto de entrega. Al devolver en las mismas condiciones, el depósito vuelve en máximo 48 horas.',
  },
];

const GUARANTEES = [
  {
    icon: Lock,
    title: 'Custodia de pagos y depósito',
    detail:
      'RUEDALO resguarda el alquiler y la garantía hasta completar la devolución con inspección fotográfica.',
  },
  {
    icon: ShieldCheck,
    title: 'Vehículos y dueños verificados',
    detail:
      'Registro de propiedad, seguro vigente y revisión de documentos antes de activar cualquier publicación.',
  },
  {
    icon: Clock,
    title: 'Entrega directa donde llegues',
    detail:
      'Retiro en aeropuerto o puntos acordados en ciudad sin mostradores ni esperas innecesarias.',
  },
  {
    icon: CreditCard,
    title: 'Pagos flexibles en dólares o bolívares',
    detail:
      'Aceptamos Tarjeta internacional, Zelle, Binance Pay y Pago Móvil con recibo inmediato.',
  },
];

export default function HowItWorksSection() {
  return (
    <section
      id="como-funciona"
      className="bg-[#F8FAFC] py-16 sm:py-20 border-y border-[#E2E8F0]"
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left column: Numbered editorial process */}
          <div className="lg:col-span-7">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36] text-balance">
              Alquilar entre particulares, simple y protegido
            </h2>
            <p className="mt-3 text-base text-[#64748B] max-w-xl leading-relaxed">
              Combinamos la variedad de dueños locales con reglas claras de
              verificación, respaldo documental y reembolso garantizado.
            </p>

            <ol className="mt-8 divide-y divide-[#E2E8F0] border-t border-[#E2E8F0]">
              {STEPS.map((step) => (
                <li
                  key={step.number}
                  className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4"
                >
                  <span className="sm:col-span-2 font-display text-sm font-bold text-[#2B4C7E] tabular-nums">
                    {step.number}
                  </span>
                  <div className="sm:col-span-10">
                    <h3 className="font-display text-base font-semibold text-[#0F1E36]">
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-sm text-[#64748B] leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* Right column: Protection summary */}
          <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8">
            <h3 className="font-display text-xl font-bold text-[#0F1E36]">
              Respaldo en cada reserva
            </h3>
            <p className="mt-2 text-sm text-[#64748B]">
              Tus datos personales y el contacto del propietario permanecen
              privados hasta que confirmamos el pago.
            </p>

            <ul className="mt-6 space-y-5">
              {GUARANTEES.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="flex items-start gap-3.5">
                    <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-[#0F1E36]">
                        {item.title}
                      </h4>
                      <p className="mt-1 text-xs sm:text-sm text-[#64748B] leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
