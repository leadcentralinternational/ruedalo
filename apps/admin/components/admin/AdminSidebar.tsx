'use client';

import Image from 'next/image';
import {
  LayoutDashboard,
  CalendarRange,
  Car,
  ShieldCheck,
  Users,
  Wallet,
  Settings,
  ExternalLink,
  X,
} from 'lucide-react';
import type { AdminSectionId } from '@/lib/admin-logic';

interface AdminSidebarProps {
  activeSection: AdminSectionId;
  onSelectSection: (section: AdminSectionId) => void;
  pendingVerificationsCount: number;
  incidentsCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  adminUser?: {
    fullName: string;
    email: string;
    role: string;
  };
}

interface NavItemConfig {
  id: AdminSectionId;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'Operación' | 'Gestión';
  count?: number;
}

export default function AdminSidebar({
  activeSection,
  onSelectSection,
  pendingVerificationsCount,
  incidentsCount,
  mobileOpen,
  onCloseMobile,
  adminUser,
}: AdminSidebarProps) {
  const navItems: NavItemConfig[] = [
    {
      id: 'resumen',
      label: 'Resumen',
      icon: LayoutDashboard,
      group: 'Operación',
    },
    {
      id: 'reservas',
      label: 'Reservas',
      icon: CalendarRange,
      group: 'Operación',
      count: incidentsCount > 0 ? incidentsCount : undefined,
    },
    {
      id: 'flota',
      label: 'Flota',
      icon: Car,
      group: 'Operación',
    },
    {
      id: 'verificaciones',
      label: 'Verificaciones',
      icon: ShieldCheck,
      group: 'Operación',
      count:
        pendingVerificationsCount > 0 ? pendingVerificationsCount : undefined,
    },
    {
      id: 'usuarios',
      label: 'Usuarios',
      icon: Users,
      group: 'Gestión',
    },
    {
      id: 'finanzas',
      label: 'Finanzas',
      icon: Wallet,
      group: 'Gestión',
    },
    {
      id: 'configuracion',
      label: 'Configuración',
      icon: Settings,
      group: 'Gestión',
    },
  ];

  const handleSelect = (id: AdminSectionId) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const renderNavGroup = (groupName: 'Operación' | 'Gestión') => {
    const items = navItems.filter((item) => item.group === groupName);
    return (
      <div className="space-y-1">
        <p className="px-3 text-xs font-medium text-[#64748B] mb-2">
          {groupName}
        </p>
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full min-h-[40px] px-3 py-2 rounded-lg flex items-center justify-between gap-2 text-sm transition-colors text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00B4D8] ${
                isActive
                  ? 'bg-[#F1F5F9] text-[#0F1E36] font-semibold'
                  : 'text-[#475569] hover:text-[#0F1E36] hover:bg-[#F8FAFC] font-medium'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#0086A8]' : 'text-[#64748B]'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span
                  className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                    item.id === 'reservas'
                      ? 'text-[#B91C1C]'
                      : 'text-[#0086A8]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white">
      {/* Brand mark */}
      <div className="h-16 px-5 border-b border-[#E2E8F0] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('resumen')}
          aria-label="Ir al resumen de RUEDALO Admin"
          className="flex items-center shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#00B4D8] rounded"
        >
          <Image
            src="/assets/aistudio/ruedalo_plano_2fbc8cad.png"
            alt="RUEDALO"
            width={132}
            height={30}
            priority
            referrerPolicy="no-referrer"
            className="h-7 w-auto object-contain"
          />
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Cerrar menú lateral"
          className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#475569] hover:bg-[#F8FAFC]"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Navigation */}
      <nav
        aria-label="Navegación administrativa"
        className="flex-1 overflow-y-auto px-3 py-5 space-y-6"
      >
        {renderNavGroup('Operación')}
        {renderNavGroup('Gestión')}
      </nav>

      {/* Footer link to public marketplace + operator info */}
      <div className="p-4 border-t border-[#E2E8F0] space-y-3 shrink-0">
        <a
          href={process.env.NEXT_PUBLIC_WEB_URL || 'https://ruedalo-web-pink.vercel.app'}
          target="_blank"
          rel="noreferrer"
          className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs font-medium text-[#0F1E36] hover:bg-[#F8FAFC] transition-colors flex items-center justify-between gap-2 whitespace-nowrap"
        >
          <span>Ver catálogo público</span>
          <ExternalLink className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
        </a>

        <div className="px-1">
          <p className="text-xs font-semibold text-[#0F1E36] truncate">
            {adminUser?.fullName || 'Operaciones RUEDALO'}
          </p>
          <p className="text-xs text-[#64748B] truncate">
            {adminUser ? `${adminUser.role} · ${adminUser.email}` : 'Administración general'}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-[#E2E8F0] bg-white sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación administrativa"
        >
          <div
            className="fixed inset-0 bg-[#0F1E36]/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full bg-white border-r border-[#E2E8F0] z-10">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
