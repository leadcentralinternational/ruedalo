import Link from 'next/link';
import { ShieldCheck, Wallet, CalendarCheck, FileCheck, ArrowRight } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import HostSection from '@/components/HostSection';

const OWNER_PILLARS = [
  {
    icon: Wallet,
    title: 'Recibes el 80% de cada alquiler',
    description:
      'Tú defines el precio por día y los días disponibles. Transferimos tu ingreso neto al finalizar cada viaje.',
  },
  {
    icon: ShieldCheck,
    title: 'Conductores verificados antes de entregar',
    description:
      'Cada arrendatario pasa por validación de identidad, licencia vigente y custodia de depósito de garantía.',
  },
  {
    icon: CalendarCheck,
    title: 'Control total de tu calendario',
    description:
      'Bloquea las fechas en las que necesites tu vehículo y decide si ofreces entrega en aeropuerto o ciudad.',
  },
  {
    icon: FileCheck,
    title: 'Requisitos claros y sencillos',
    description:
      'Título o registro de propiedad vigente (INTT), póliza de seguro obligatoria y fotografías actuales.',
  },
];

export default function AnfitrionesPage() {
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
      <Navbar />

      <main className="flex-1">
        {/* Intro + live calculator */}
        <div className="pt-4">
          <HostSection />
        </div>

        {/* Owner pillars */}
        <section className="bg-[#F8FAFC] border-t border-[#E2E8F0] py-16">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
                Diseñado para proteger tu vehículo y tu tiempo
              </h2>
              <p className="mt-2.5 text-sm sm:text-base text-[#64748B]">
                Tus datos de contacto y dirección nunca se muestran en público
                hasta que RUEDALO confirma el pago del cliente.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-6">
              {OWNER_PILLARS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-white border border-[#E2E8F0] p-6 flex items-start gap-4"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-display text-base font-bold text-[#0F1E36]">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-sm text-[#64748B] leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
              <div>
                <h3 className="font-display text-lg font-bold text-[#0F1E36]">
                  ¿Listo para activar tu primer vehículo?
                </h3>
                <p className="mt-1 text-sm text-[#64748B]">
                  Publicar toma menos de 3 minutos y aparecerá de inmediato en
                  el catálogo.
                </p>
              </div>
              <Link
                href="/publicar"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Ir a Publica tu carro</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
