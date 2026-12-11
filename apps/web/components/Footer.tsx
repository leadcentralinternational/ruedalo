import Link from 'next/link';
import Image from 'next/image';
import { POPULAR_CITIES } from '@/lib/catalog';
import type { VehicleCategory } from '@/lib/rental-logic';

const FOOTER_CATEGORIES: VehicleCategory[] = [
  'SUV',
  'Eléctricos',
  '4x4',
  'Sedán',
  'Aeropuerto',
];

export default function Footer() {
  return (
    <footer className="bg-white border-t border-[#E2E8F0]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          {/* Brand column */}
          <div className="md:col-span-4">
            <Link href="/" aria-label="RUEDALO inicio" className="inline-block">
              <Image
                src="/assets/aistudio/ruedalo_plano_2fbc8cad.png"
                alt="RUEDALO"
                width={136}
                height={32}
                referrerPolicy="no-referrer"
                className="h-7 w-auto object-contain"
              />
            </Link>
            <p className="mt-3 text-sm text-[#64748B] leading-relaxed max-w-xs">
              Alquiler de carros entre particulares con verificación de
              identidad, pagos bajo custodia y reembolso garantizado.
            </p>
          </div>

          {/* Destinos */}
          <div className="md:col-span-3">
            <h3 className="text-xs font-semibold text-[#0F1E36]">Destinos</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
              {POPULAR_CITIES.map((city) => (
                <li key={city}>
                  <Link
                    href={`/explorar?ciudad=${encodeURIComponent(city)}`}
                    className="hover:text-[#0F1E36] transition-colors"
                  >
                    {city}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Categorías */}
          <div className="md:col-span-2">
            <h3 className="text-xs font-semibold text-[#0F1E36]">Categorías</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
              {FOOTER_CATEGORIES.map((cat) => (
                <li key={cat}>
                  <Link
                    href={`/explorar?categoria=${encodeURIComponent(cat)}`}
                    className="hover:text-[#0F1E36] transition-colors"
                  >
                    {cat}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Plataforma */}
          <div className="md:col-span-3">
            <h3 className="text-xs font-semibold text-[#0F1E36]">RUEDALO</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#64748B]">
              <li>
                <Link
                  href="/como-funciona"
                  className="hover:text-[#0F1E36] transition-colors"
                >
                  Cómo funciona y protección
                </Link>
              </li>
              <li>
                <Link
                  href="/anfitriones"
                  className="hover:text-[#0F1E36] transition-colors"
                >
                  Calculadora para anfitriones (80%)
                </Link>
              </li>
              <li>
                <Link
                  href="/publicar"
                  className="hover:text-[#0F1E36] transition-colors"
                >
                  Publica tu carro
                </Link>
              </li>
              <li>
                <Link
                  href="/mis-viajes"
                  className="hover:text-[#0F1E36] transition-colors"
                >
                  Mis viajes y favoritos
                </Link>
              </li>
              <li>
                <Link
                  href="/ingresar"
                  className="hover:text-[#0F1E36] transition-colors"
                >
                  Iniciar sesión / Registro
                </Link>
              </li>
              <li>
                <Link
                  href="/perfil"
                  className="hover:text-[#0F1E36] transition-colors"
                >
                  Mi perfil y verificaciones
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B]">
          <p>© {new Date().getFullYear()} RUEDALO. Todos los derechos reservados.</p>
          <p>Pagos protegidos · Tarjeta · Zelle · Binance Pay · Pago Móvil</p>
        </div>
      </div>
    </footer>
  );
}
