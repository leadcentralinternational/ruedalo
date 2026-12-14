'use client';

import { useMemo, useState } from 'react';
import { Search, X, UserCheck, Ban, CheckCircle2 } from 'lucide-react';
import { formatCurrencyUsd, type AdminUserRecord } from '@/lib/admin-logic';
import type { UserRole } from '@/lib/auth-verification';
import { DecisionStatusLabel } from './AdminStatusText';

interface AdminUsersSectionProps {
  users: AdminUserRecord[];
  onToggleSuspension: (userId: string) => void;
  onUpdateRole: (userId: string, role: UserRole) => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  conductor: 'Conductor',
  anfitrion: 'Anfitrión',
  ambos: 'Anfitrión y conductor',
};

export default function AdminUsersSection({
  users,
  onToggleSuspension,
  onUpdateRole,
}: AdminUsersSectionProps) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'todos' | UserRole>('todos');
  const [accountFilter, setAccountFilter] = useState<
    'todas' | 'Activa' | 'Suspendida'
  >('todas');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'todos' && u.role !== roleFilter) return false;
      if (accountFilter !== 'todas' && u.accountStatus !== accountFilter) {
        return false;
      }
      if (q.length > 0) {
        const hay = [u.fullName, u.email, u.city, u.phone]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, query, roleFilter, accountFilter]);

  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedUserId) ?? null,
    [users, selectedUserId]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F1E36] text-balance">
          Usuarios y anfitriones
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Directorio de conductores y propietarios registrados, estado de verificación KYC y control de acceso.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor="users-search" className="sr-only">
              Buscar usuarios por nombre, correo, ciudad o teléfono
            </label>
            <Search
              className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="users-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre, correo electrónico o ciudad..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-[#CBD5E1] text-sm text-[#0F1E36] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#00B4D8]"
            />
          </div>

          <select
            aria-label="Filtrar por estado de cuenta"
            value={accountFilter}
            onChange={(e) =>
              setAccountFilter(
                e.target.value as 'todas' | 'Activa' | 'Suspendida'
              )
            }
            className="min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
          >
            <option value="todas">Todas las cuentas</option>
            <option value="Activa">Activas</option>
            <option value="Suspendida">Suspendidas</option>
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg self-start overflow-x-auto">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'anfitrion', label: 'Anfitriones' },
              { id: 'conductor', label: 'Conductores' },
              { id: 'ambos', label: 'Ambos roles' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                roleFilter === tab.id
                  ? 'bg-white text-[#0F1E36] shadow-xs font-semibold'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Users table */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        {filteredUsers.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[#0F1E36]">
              No se encontraron usuarios con esos criterios
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setRoleFilter('todos');
                setAccountFilter('todas');
              }}
              className="mt-3 min-h-[38px] px-4 py-2 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F1E36]"
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                  <th className="py-3 px-4 whitespace-nowrap">Usuario</th>
                  <th className="py-3 px-4 whitespace-nowrap">Rol y ciudad</th>
                  <th className="py-3 px-4 whitespace-nowrap">KYC</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Actividad
                  </th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Volumen
                  </th>
                  <th className="py-3 px-4 whitespace-nowrap">Cuenta</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">
                    Acción
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {filteredUsers.map((user) => (
                  <tr
                    key={user.id}
                    className="hover:bg-[#F8FAFC] transition-colors"
                  >
                    <td className="py-3.5 px-4 min-w-[200px]">
                      <p className="font-medium text-[#0F1E36]">
                        {user.fullName}
                      </p>
                      <p className="text-xs text-[#64748B]">{user.email}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="text-xs font-medium text-[#0F1E36]">
                        {ROLE_LABELS[user.role]}
                      </p>
                      <p className="text-xs text-[#64748B]">{user.city}</p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <DecisionStatusLabel status={user.kycStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap text-xs text-[#64748B] tabular-nums">
                      <p className="font-semibold text-[#0F1E36]">
                        {user.tripsCompleted} viajes
                      </p>
                      <p>{user.vehiclesCount} carros</p>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap font-mono text-sm font-semibold text-[#0F1E36] tabular-nums">
                      {formatCurrencyUsd(user.totalVolumeUsd)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {user.accountStatus === 'Activa' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D]">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Activa
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C]">
                          <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                          Suspendida
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedUserId(user.id)}
                        aria-label={`Gestionar usuario ${user.fullName}`}
                        className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#CBD5E1] text-xs font-medium text-[#0F1E36] hover:bg-white transition-colors"
                      >
                        Gestionar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* User Detail Slide-Over */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Perfil de usuario ${selectedUser.fullName}`}
        >
          <div
            className="fixed inset-0 bg-[#0F1E36]/40 backdrop-blur-[1px]"
            onClick={() => setSelectedUserId(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md bg-white h-full border-l border-[#E2E8F0] flex flex-col">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <p className="text-xs text-[#64748B]">
                  Miembro desde {selectedUser.joinedAt}
                </p>
                <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                  {selectedUser.fullName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserId(null)}
                aria-label="Cerrar panel de usuario"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F8FAFC]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <div className="grid grid-cols-2 gap-4 text-xs pb-5 border-b border-[#E2E8F0]">
                <div>
                  <p className="text-[#64748B]">Correo electrónico</p>
                  <p className="font-medium text-[#0F1E36] mt-0.5 break-all">
                    {selectedUser.email}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Teléfono</p>
                  <p className="font-mono text-[#0F1E36] mt-0.5 tabular-nums">
                    {selectedUser.phone}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Ciudad principal</p>
                  <p className="font-medium text-[#0F1E36] mt-0.5">
                    {selectedUser.city}
                  </p>
                </div>
                <div>
                  <p className="text-[#64748B]">Verificación KYC</p>
                  <div className="mt-0.5">
                    <DecisionStatusLabel status={selectedUser.kycStatus} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pb-5 border-b border-[#E2E8F0]">
                <div>
                  <p className="text-xs text-[#64748B]">Viajes</p>
                  <p className="mt-1 font-mono text-lg font-bold text-[#0F1E36] tabular-nums">
                    {selectedUser.tripsCompleted}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#64748B]">Vehículos</p>
                  <p className="mt-1 font-mono text-lg font-bold text-[#0F1E36] tabular-nums">
                    {selectedUser.vehiclesCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#64748B]">Volumen</p>
                  <p className="mt-1 font-mono text-lg font-bold text-[#0F1E36] tabular-nums">
                    {formatCurrencyUsd(selectedUser.totalVolumeUsd)}
                  </p>
                </div>
              </div>

              {/* Role selector */}
              <div>
                <label
                  htmlFor="user-role-select"
                  className="block text-xs font-semibold text-[#0F1E36] mb-1.5"
                >
                  Rol en la plataforma
                </label>
                <select
                  id="user-role-select"
                  value={selectedUser.role}
                  onChange={(e) =>
                    onUpdateRole(selectedUser.id, e.target.value as UserRole)
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F1E36] focus:outline-none focus:border-[#00B4D8]"
                >
                  <option value="conductor">Conductor</option>
                  <option value="anfitrion">Anfitrión</option>
                  <option value="ambos">Anfitrión y conductor</option>
                </select>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
              <span className="text-xs text-[#64748B]">
                Estado:{' '}
                <strong className="text-[#0F1E36]">
                  {selectedUser.accountStatus}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => onToggleSuspension(selectedUser.id)}
                className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  selectedUser.accountStatus === 'Activa'
                    ? 'border border-[#FCA5A5] bg-white hover:bg-[#FEF2F2] text-[#B91C1C]'
                    : 'bg-[#0F1E36] hover:bg-[#2B4C7E] text-white'
                }`}
              >
                {selectedUser.accountStatus === 'Activa' ? (
                  <>
                    <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Suspender cuenta</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reactivar cuenta</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
