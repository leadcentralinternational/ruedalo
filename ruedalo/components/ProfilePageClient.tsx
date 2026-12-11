'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  LogOut,
  ShieldCheck,
  Car,
  User,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import IdentityVerificationSection from '@/components/IdentityVerificationSection';
import VehicleVerificationSection from '@/components/VehicleVerificationSection';
import { useAuthStore } from '@/lib/use-auth-store';
import { useRuedaloStore } from '@/lib/use-ruedalo-store';
import {
  computeIdentityProgress,
  getInitials,
  getProviderLabel,
  getStatusLabel,
  type UserRole,
} from '@/lib/auth-verification';

type ProfileTab = 'identidad' | 'carros' | 'datos';

export default function ProfilePageClient() {
  const router = useRouter();
  const {
    user,
    identity,
    vehicleVerifications,
    updateProfile,
    signOut,
    submitIdentityDocument,
    submitDriverLicense,
    submitMedicalSelfie,
    verifyPhone,
    submitVehicleVerification,
  } = useAuthStore();
  const { customVehicles } = useRuedaloStore();

  const [activeTab, setActiveTab] = useState<ProfileTab>('identidad');

  // Account edit fields (synced lazily on edit)
  const [editName, setEditName] = useState<string | null>(null);
  const [editPhone, setEditPhone] = useState<string | null>(null);
  const [editCity, setEditCity] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<UserRole | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const identityProgress = computeIdentityProgress(identity);

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
        <Navbar />

        <main className="flex-1 py-16 sm:py-24">
          <div className="max-w-lg mx-auto px-4 sm:px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center mx-auto text-[#2B4C7E]">
              <User className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36]">
              Inicia sesión para ver tu perfil
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[#64748B] leading-relaxed">
              Desde tu perfil puedes completar los métodos de validación de
              identidad y subir la documentación de tus carros.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row justify-center gap-3">
              <Link
                href="/ingresar"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>Iniciar sesión</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/registro"
                className="min-h-[46px] px-6 py-3 rounded-xl border border-[#CBD5E1] text-[#0F1E36] text-sm font-medium hover:bg-[#F8FAFC] inline-flex items-center justify-center transition-colors"
              >
                Crear cuenta
              </Link>
            </div>
          </div>
        </main>

        <Footer />
      </div>
    );
  }

  const currentName = editName ?? user.fullName;
  const currentPhone = editPhone ?? user.phone;
  const currentCity = editCity ?? user.city;
  const currentRole = editRole ?? user.role;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (currentName.trim().length < 2) return;
    updateProfile({
      fullName: currentName.trim(),
      phone: currentPhone.trim(),
      city: currentCity.trim(),
      role: currentRole,
    });
    setSavedNotice(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
      <Navbar />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          {/* Profile header */}
          <div className="pb-8 border-b border-[#E2E8F0] flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#0F1E36] text-white font-display text-lg font-bold flex items-center justify-center shrink-0">
                {getInitials(user.fullName)}
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F1E36] truncate">
                  {user.fullName}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#64748B] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span>{user.email}</span>
                  <span aria-hidden="true">·</span>
                  <span>Acceso con {getProviderLabel(user.provider)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Identidad: {getStatusLabel(identityProgress.overallStatus)}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                signOut();
                router.push('/ingresar');
              }}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#CBD5E1] text-xs font-semibold text-[#0F1E36] hover:bg-[#F8FAFC] inline-flex items-center justify-center gap-2 self-start md:self-auto transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          </div>

          {/* Profile section tabs */}
          <div
            role="tablist"
            aria-label="Secciones del perfil"
            className="mt-6 flex items-center gap-2 overflow-x-auto pb-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'identidad'}
              onClick={() => setActiveTab('identidad')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === 'identidad'
                  ? 'bg-[#0F1E36] text-white'
                  : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>
                Validación de identidad ({identityProgress.completed}/
                {identityProgress.total})
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'carros'}
              onClick={() => setActiveTab('carros')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === 'carros'
                  ? 'bg-[#0F1E36] text-white'
                  : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              <Car className="w-4 h-4" aria-hidden="true" />
              <span>Validación de carros ({vehicleVerifications.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'datos'}
              onClick={() => setActiveTab('datos')}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'datos'
                  ? 'bg-[#0F1E36] text-white'
                  : 'bg-[#F8FAFC] text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              <User className="w-4 h-4" aria-hidden="true" />
              <span>Datos de cuenta</span>
            </button>
          </div>

          {/* Active tab content */}
          <div className="mt-8">
            {activeTab === 'identidad' && (
              <IdentityVerificationSection
                identity={identity}
                onVerifyPhone={verifyPhone}
                onSubmitDocument={submitIdentityDocument}
                onSubmitLicense={submitDriverLicense}
                onSubmitMedicalSelfie={submitMedicalSelfie}
              />
            )}

            {activeTab === 'carros' && (
              <VehicleVerificationSection
                userVehicles={customVehicles}
                verifications={vehicleVerifications}
                onSubmitVerification={submitVehicleVerification}
              />
            )}

            {activeTab === 'datos' && (
              <form
                onSubmit={handleSaveProfile}
                className="max-w-2xl rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-7 space-y-5"
              >
                <div className="pb-4 border-b border-[#E2E8F0]">
                  <h2 className="font-display text-lg font-bold text-[#0F1E36]">
                    Información personal
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Estos datos se usan para prellenar tus reservas y
                    publicaciones.
                  </p>
                </div>

                {savedNotice && (
                  <div
                    role="status"
                    className="rounded-xl bg-[#F8FAFC] border border-[#00B4D8]/40 px-4 py-3 text-xs font-medium text-[#0F1E36] flex items-center gap-2"
                  >
                    <CheckCircle2
                      className="w-4 h-4 text-[#0086A8]"
                      aria-hidden="true"
                    />
                    <span>Cambios guardados en tu perfil.</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="prof-name"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Nombre y apellido
                    </label>
                    <input
                      id="prof-name"
                      type="text"
                      value={currentName}
                      onChange={(e) => {
                        setEditName(e.target.value);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prof-phone"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Teléfono / WhatsApp
                    </label>
                    <input
                      id="prof-phone"
                      type="tel"
                      value={currentPhone}
                      onChange={(e) => {
                        setEditPhone(e.target.value);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="prof-city"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Ciudad principal
                    </label>
                    <input
                      id="prof-city"
                      type="text"
                      value={currentCity}
                      onChange={(e) => {
                        setEditCity(e.target.value);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="prof-role"
                      className="block text-xs font-medium text-[#0F1E36]"
                    >
                      Perfil en RUEDALO
                    </label>
                    <select
                      id="prof-role"
                      value={currentRole}
                      onChange={(e) => {
                        setEditRole(e.target.value as UserRole);
                        setSavedNotice(false);
                      }}
                      className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    >
                      <option value="conductor">Conductor (Alquilar)</option>
                      <option value="anfitrion">Anfitrión (Publicar carros)</option>
                      <option value="ambos">Conductor y Anfitrión</option>
                    </select>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-sm font-semibold transition-colors"
                  >
                    Guardar cambios
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
