'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

const FAQS = [
  {
    q: '¿Cuánto tarda la verificación de mi cuenta y licencia?',
    a: 'La validación de cédula, selfie y licencia de conducir vigente se procesa en menos de 24 horas. Una vez aprobado puedes reservar al instante.',
  },
  {
    q: '¿Le pago directamente al dueño del carro?',
    a: 'No. Todos los pagos se realizan a RUEDALO (Tarjeta, Zelle, Binance Pay o Pago Móvil). Nosotros custodiamos los fondos hasta confirmar la entrega satisfactoria.',
  },
  {
    q: '¿Cuándo me devuelven el depósito de garantía?',
    a: 'Al finalizar el viaje y verificar con las fotografías que el vehículo regresa en las mismas condiciones, el depósito se reembolsa en un máximo de 48 horas.',
  },
  {
    q: '¿Cómo recibo el carro al llegar al aeropuerto?',
    a: 'Al confirmarse el pago desbloqueamos el contacto directo del anfitrión y el punto exacto de entrega en terminal o zona acordada, sin filas en mostradores.',
  },
  {
    q: '¿Cuánto gana el propietario por alquilar su vehículo?',
    a: 'El dueño define su tarifa diaria y recibe el 80% neto de cada alquiler. RUEDALO retiene el 20% por verificación de usuarios, gestión de cobros y soporte.',
  },
];

export default function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
      {FAQS.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div key={item.q}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              className="w-full py-5 flex items-center justify-between gap-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00B4D8]"
            >
              <span className="font-display text-base font-semibold text-[#0F1E36]">
                {item.q}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform duration-200 ${
                  isOpen ? 'rotate-180 text-[#0F1E36]' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {isOpen && (
              <p className="pb-5 text-sm text-[#64748B] leading-relaxed max-w-3xl">
                {item.a}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
