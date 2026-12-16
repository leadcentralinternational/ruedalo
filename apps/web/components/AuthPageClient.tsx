'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { captureFirstTouchUtm } from '@/lib/utm';
import {
  Mail,
  Lock,
  User,
  Phone,
  ShieldCheck,
  Car,
  IdCard,
  Chrome,
  Smartphone,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useAuthStore } from '@/lib/use-auth-store';
import {
  validateLoginForm,
  validateRegisterForm,
  type AuthProvider,
  type UserRole,
} from '@/lib/auth-verification';

interface AuthPageClientProps {
  mode: 'login' | 'register';
}

export default function AuthPageClient({ mode }: AuthPageClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlError = searchParams.get('error');
  const { user, signIn, signInWithEmail, signUpWithEmail, signInWithGoogle } =
    useAuthStore();

  const [socialStep, setSocialStep] = useState<'google' | 'apple' | null>(null);
  const [socialName, setSocialName] = useState('');
  const [socialEmail, setSocialEmail] = useState('');
  const [socialError, setSocialError] = useState<string | null>(null);
  const [authStatusMessage, setAuthStatusMessage] = useState<string | null>(null);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(
    urlError === 'admin_not_allowed'
      ? 'Las cuentas administrativas deben ingresar exclusivamente por el Backoffice Admin.'
      : urlError === 'auth_callback_failed'
        ? 'No se pudo completar el inicio de sesión. Intenta nuevamente.'
        : null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    captureFirstTouchUtm();
  }, []);

  // Email login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Email register state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regRole, setRegRole] = useState<UserRole>('ambos');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});

  const openSocialProvider = async (provider: 'google' | 'apple') => {
    setAuthErrorMessage(null);
    setAuthStatusMessage(null);
    setSocialError(null);

    if (provider === 'google') {
      setIsSubmitting(true);
      try {
        await signInWithGoogle('/perfil');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'No se pudo iniciar con Google.';
        setAuthErrorMessage(
          msg.toLowerCase().includes('provider') || msg.toLowerCase().includes('enabled')
            ? 'Google OAuth aún no está habilitado en Supabase Auth; puedes registrarte o ingresar con correo y clave.'
            : msg
        );
        setIsSubmitting(false);
      }
      return;
    }

    if (provider === 'apple') {
      setAuthErrorMessage(
        'El acceso con Apple ID se habilitará próximamente. Por ahora ingresa con Google o con tu correo y contraseña.'
      );
      return;
    }
  };

  const handleSocialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socialStep) return;

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (socialName.trim().length < 2 || !emailPattern.test(socialEmail.trim())) {
      setSocialError('Verifica tu nombre y correo antes de continuar.');
      return;
    }

    signIn({
      fullName: socialName.trim(),
      email: socialEmail.trim(),
      provider: socialStep as AuthProvider,
      role: regRole,
    });
    router.push('/perfil');
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErrorMessage(null);
    setAuthStatusMessage(null);
    const validationErrors = validateLoginForm({
      email: loginEmail,
      password: loginPassword,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setIsSubmitting(true);
    try {
      await signInWithEmail({ email: loginEmail, password: loginPassword });
      router.push('/perfil');
    } catch (err) {
      setAuthErrorMessage(
        err instanceof Error ? err.message : 'Correo o contraseña inválidos.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErrorMessage(null);
    setAuthStatusMessage(null);
    const validationErrors = validateRegisterForm({
      fullName,
      email: regEmail,
      phone: regPhone,
      password: regPassword,
      confirmPassword: regConfirm,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setIsSubmitting(true);
    try {
      const data = await signUpWithEmail({
        fullName,
        email: regEmail,
        phone: regPhone,
        password: regPassword,
        role: regRole,
      });
      if (data.session) {
        router.push('/perfil');
      } else {
        setAuthStatusMessage(
          '¡Cuenta creada! Revisa tu bandeja de entrada para confirmar tu correo antes de iniciar sesión.'
        );
      }
    } catch (err) {
      setAuthErrorMessage(
        err instanceof Error ? err.message : 'No se pudo completar el registro.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
      <Navbar />

      <main className="flex-1 py-10 sm:py-16">
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            {/* Left column: Minimalist trust context */}
            <div className="lg:col-span-5 space-y-6 lg:pt-4">
              <div>
                <h1 className="font-display text-[clamp(1.9rem,3.2vw,2.65rem)] leading-[1.1] font-bold tracking-tight text-[#0F1E36] text-balance">
                  {mode === 'login'
                    ? 'Inicia sesión en tu cuenta RUEDALO'
                    : 'Crea tu cuenta y verifica tu perfil en minutos'}
                </h1>
                <p className="mt-3 text-sm sm:text-base text-[#64748B] leading-relaxed">
                  Accede con Google, Apple o tu correo para gestionar reservas,
                  completar tu validación de identidad y certificar tus carros.
                </p>
              </div>

              {user && (
                <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-[#64748B]">Sesión activa</p>
                    <p className="text-sm font-semibold text-[#0F1E36] truncate">
                      {user.fullName}
                    </p>
                  </div>
                  <Link
                    href="/perfil"
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0F1E36] text-white text-xs font-semibold hover:bg-[#2B4C7E] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                  >
                    <span>Ir a mi perfil</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              )}

              <ul className="pt-4 border-t border-[#E2E8F0] space-y-4">
                <li className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
                    <IdCard className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F1E36]">
                      Validación de identidad en menos de 24 h
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                      Cédula o pasaporte, licencia vigente, certificado médico
                      vial y selfie biométrica desde tu perfil.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
                    <Car className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F1E36]">
                      Verificación documental para tus carros
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                      Sube registro INTT, carnet de circulación, póliza de
                      seguro y fotos de inspección para activar tus vehículos.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2B4C7E] shrink-0">
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F1E36]">
                      Privacidad protegida por defecto
                    </h2>
                    <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                      Tus documentos se usan únicamente para validar tu cuenta y
                      nunca se comparten con terceros sin reserva confirmada.
                    </p>
                  </div>
                </li>
              </ul>
            </div>

            {/* Right column: Auth form card */}
            <div className="lg:col-span-7">
              <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 shadow-[0_14px_34px_-18px_rgba(15,30,54,0.12)]">
                {/* Mode switcher */}
                <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
                  <div className="flex items-center gap-6 text-sm font-semibold">
                    <Link
                      href="/ingresar"
                      aria-current={mode === 'login' ? 'page' : undefined}
                      className={`pb-2 -mb-[21px] border-b-2 transition-colors ${
                        mode === 'login'
                          ? 'text-[#0F1E36] border-[#00B4D8]'
                          : 'text-[#64748B] border-transparent hover:text-[#0F1E36]'
                      }`}
                    >
                      Iniciar sesión
                    </Link>
                    <Link
                      href="/registro"
                      aria-current={mode === 'register' ? 'page' : undefined}
                      className={`pb-2 -mb-[21px] border-b-2 transition-colors ${
                        mode === 'register'
                          ? 'text-[#0F1E36] border-[#00B4D8]'
                          : 'text-[#64748B] border-transparent hover:text-[#0F1E36]'
                      }`}
                    >
                      Crear cuenta
                    </Link>
                  </div>
                </div>

                {authErrorMessage && (
                  <div
                    role="alert"
                    className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                  >
                    {authErrorMessage}
                  </div>
                )}

                {authStatusMessage && (
                  <div
                    role="status"
                    className="mt-4 rounded-lg border border-[#00B4D8]/40 bg-[#F0FDFA] px-3.5 py-2.5 text-xs text-[#0F1E36]"
                  >
                    {authStatusMessage}
                  </div>
                )}

                {socialStep ? (
                  <form
                    onSubmit={handleSocialSubmit}
                    noValidate
                    className="mt-6 space-y-5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setSocialStep(null)}
                        className="text-xs font-medium text-[#64748B] hover:text-[#0F1E36] inline-flex items-center gap-1.5"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Volver a opciones de acceso</span>
                      </button>
                      <span className="text-xs font-semibold text-[#2B4C7E]">
                        {socialStep === 'google'
                          ? 'Cuenta de Google'
                          : 'Apple ID'}
                      </span>
                    </div>

                    <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
                      <h2 className="font-display text-base font-bold text-[#0F1E36]">
                        {socialStep === 'google'
                          ? 'Confirma tu cuenta de Google'
                          : 'Confirma tu acceso con Apple'}
                      </h2>
                      <p className="mt-1 text-xs text-[#64748B]">
                        Verifica los datos con los que se creará o abrirá tu
                        perfil de RUEDALO.
                      </p>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label
                          htmlFor="social-name"
                          className="block text-xs font-medium text-[#0F1E36]"
                        >
                          Nombre completo
                        </label>
                        <input
                          id="social-name"
                          type="text"
                          value={socialName}
                          onChange={(e) => setSocialName(e.target.value)}
                          className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="social-email"
                          className="block text-xs font-medium text-[#0F1E36]"
                        >
                          Correo de {socialStep === 'google' ? 'Google' : 'Apple'}
                        </label>
                        <input
                          id="social-email"
                          type="email"
                          value={socialEmail}
                          onChange={(e) => setSocialEmail(e.target.value)}
                          className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                        />
                      </div>
                    </div>

                    {socialError && (
                      <p role="alert" className="text-xs text-red-700">
                        {socialError}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>
                        {socialStep === 'google'
                          ? 'Confirmar y entrar con Google'
                          : 'Confirmar y entrar con Apple'}
                      </span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </form>
                ) : (
                  <>
                    {/* Google & Apple SSO Buttons */}
                    <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => openSocialProvider('google')}
                        className="min-h-[48px] px-4 py-3 rounded-xl bg-white border border-[#CBD5E1] hover:border-[#0F1E36] hover:bg-[#F8FAFC] text-sm font-semibold text-[#0F1E36] inline-flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00B4D8]"
                      >
                        <Chrome
                          className="w-4 h-4 text-[#2B4C7E] shrink-0"
                          aria-hidden="true"
                        />
                        <span>Continuar con Google</span>
                      </button>

                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => openSocialProvider('apple')}
                        className="min-h-[48px] px-4 py-3 rounded-xl bg-[#0F1E36] hover:bg-[#2B4C7E] text-sm font-semibold text-white inline-flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00B4D8]"
                      >
                        <Smartphone
                          className="w-4 h-4 text-white shrink-0"
                          aria-hidden="true"
                        />
                        <span>Continuar con Apple</span>
                      </button>
                    </div>

                    {/* Hairline divider */}
                    <div className="my-6 flex items-center gap-3 text-xs text-[#64748B]">
                      <span className="h-px flex-1 bg-[#E2E8F0]" />
                      <span>o continúa con tu correo</span>
                      <span className="h-px flex-1 bg-[#E2E8F0]" />
                    </div>

                    {mode === 'login' ? (
                      <form
                        onSubmit={handleLoginSubmit}
                        noValidate
                        className="space-y-4"
                      >
                        <div>
                          <label
                            htmlFor="login-email"
                            className="block text-xs font-medium text-[#0F1E36]"
                          >
                            Correo electrónico
                          </label>
                          <div className="mt-1.5 relative">
                            <Mail
                              className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              id="login-email"
                              type="email"
                              value={loginEmail}
                              onChange={(e) => setLoginEmail(e.target.value)}
                              placeholder="tu@correo.com"
                              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                            />
                          </div>
                          {errors.email && (
                            <p role="alert" className="mt-1 text-xs text-red-700">
                              {errors.email}
                            </p>
                          )}
                        </div>

                        <div>
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor="login-password"
                              className="block text-xs font-medium text-[#0F1E36]"
                            >
                              Contraseña
                            </label>
                            <Link
                              href="/recuperar-clave"
                              className="text-xs font-medium text-[#2B4C7E] hover:underline"
                            >
                              ¿Olvidaste tu contraseña?
                            </Link>
                          </div>
                          <div className="mt-1.5 relative">
                            <Lock
                              className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              id="login-password"
                              type="password"
                              value={loginPassword}
                              onChange={(e) => setLoginPassword(e.target.value)}
                              placeholder="Mínimo 6 caracteres"
                              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                            />
                          </div>
                          {errors.password && (
                            <p role="alert" className="mt-1 text-xs text-red-700">
                              {errors.password}
                            </p>
                          )}
                        </div>

                        <button
                          type="submit"
                          className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1E36]"
                        >
                          Iniciar sesión
                        </button>

                        <p className="pt-2 text-center text-xs text-[#64748B]">
                          ¿Primera vez en RUEDALO?{' '}
                          <Link
                            href="/registro"
                            className="font-semibold text-[#2B4C7E] hover:text-[#0F1E36] underline underline-offset-4"
                          >
                            Crea tu cuenta
                          </Link>
                        </p>
                      </form>
                    ) : (
                      <form
                        onSubmit={handleRegisterSubmit}
                        noValidate
                        className="space-y-4"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label
                              htmlFor="reg-name"
                              className="block text-xs font-medium text-[#0F1E36]"
                            >
                              Nombre y apellido
                            </label>
                            <div className="mt-1.5 relative">
                              <User
                                className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                aria-hidden="true"
                              />
                              <input
                                id="reg-name"
                                type="text"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                placeholder="Ej. Sofía Marcano"
                                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                              />
                            </div>
                            {errors.fullName && (
                              <p
                                role="alert"
                                className="mt-1 text-xs text-red-700"
                              >
                                {errors.fullName}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="reg-phone"
                              className="block text-xs font-medium text-[#0F1E36]"
                            >
                              Teléfono / WhatsApp
                            </label>
                            <div className="mt-1.5 relative">
                              <Phone
                                className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                aria-hidden="true"
                              />
                              <input
                                id="reg-phone"
                                type="tel"
                                value={regPhone}
                                onChange={(e) => setRegPhone(e.target.value)}
                                placeholder="+58 412 555 1234"
                                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                              />
                            </div>
                            {errors.phone && (
                              <p
                                role="alert"
                                className="mt-1 text-xs text-red-700"
                              >
                                {errors.phone}
                              </p>
                            )}
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor="reg-email"
                            className="block text-xs font-medium text-[#0F1E36]"
                          >
                            Correo electrónico
                          </label>
                          <div className="mt-1.5 relative">
                            <Mail
                              className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              id="reg-email"
                              type="email"
                              value={regEmail}
                              onChange={(e) => setRegEmail(e.target.value)}
                              placeholder="sofia@correo.com"
                              className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                            />
                          </div>
                          {errors.email && (
                            <p role="alert" className="mt-1 text-xs text-red-700">
                              {errors.email}
                            </p>
                          )}
                        </div>

                        <div>
                          <span className="block text-xs font-medium text-[#0F1E36]">
                            ¿Cómo usarás RUEDALO?
                          </span>
                          <div className="mt-1.5 grid grid-cols-3 gap-2">
                            {(
                              [
                                { id: 'conductor', label: 'Alquilar carros' },
                                { id: 'anfitrion', label: 'Publicar carros' },
                                { id: 'ambos', label: 'Ambos' },
                              ] as { id: UserRole; label: string }[]
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={regRole === opt.id}
                                onClick={() => setRegRole(opt.id)}
                                className={`min-h-[40px] px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                                  regRole === opt.id
                                    ? 'bg-[#0F1E36] text-white border-[#0F1E36]'
                                    : 'bg-white text-[#64748B] border-[#CBD5E1] hover:text-[#0F1E36]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label
                              htmlFor="reg-password"
                              className="block text-xs font-medium text-[#0F1E36]"
                            >
                              Contraseña
                            </label>
                            <input
                              id="reg-password"
                              type="password"
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              placeholder="Mínimo 6 caracteres"
                              className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                            />
                            {errors.password && (
                              <p
                                role="alert"
                                className="mt-1 text-xs text-red-700"
                              >
                                {errors.password}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="reg-confirm"
                              className="block text-xs font-medium text-[#0F1E36]"
                            >
                              Confirmar contraseña
                            </label>
                            <input
                              id="reg-confirm"
                              type="password"
                              value={regConfirm}
                              onChange={(e) => setRegConfirm(e.target.value)}
                              placeholder="Repite tu contraseña"
                              className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-[#0F1E36] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                            />
                            {errors.confirmPassword && (
                              <p
                                role="alert"
                                className="mt-1 text-xs text-red-700"
                              >
                                {errors.confirmPassword}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="submit"
                          className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] font-semibold text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F1E36]"
                        >
                          Crear cuenta y continuar al perfil
                        </button>

                        <p className="pt-2 text-center text-xs text-[#64748B]">
                          ¿Ya tienes cuenta?{' '}
                          <Link
                            href="/ingresar"
                            className="font-semibold text-[#2B4C7E] hover:text-[#0F1E36] underline underline-offset-4"
                          >
                            Inicia sesión
                          </Link>
                        </p>
                      </form>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
