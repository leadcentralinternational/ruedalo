'use client';

import { useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { Mail, Lock, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';

function RecoverPasswordContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const isUpdateMode = searchParams.get('mode') === 'update';

  const [email, setEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent('/recuperar-clave?mode=update')}`;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo }
      );
      if (resetErr) throw resetErr;
      setSuccess(
        'Te enviamos un enlace a tu correo para restablecer tu contraseña.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo enviar el correo.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error: updErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updErr) throw updErr;
      setSuccess('Contraseña actualizada correctamente. Redirigiendo...');
      setTimeout(() => router.push('/perfil'), 1200);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo actualizar la contraseña.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F1E36]">
      <Navbar />
      <main className="flex-1 py-12 sm:py-20">
        <div className="max-w-md mx-auto px-4">
          <Link
            href="/ingresar"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F1E36]"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Volver a iniciar sesión</span>
          </Link>

          <div className="mt-5 rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-sm">
            <h1 className="font-display text-2xl font-bold text-[#0F1E36]">
              {isUpdateMode ? 'Nueva contraseña' : 'Recuperar contraseña'}
            </h1>
            <p className="mt-2 text-sm text-[#64748B]">
              {isUpdateMode
                ? 'Ingresa tu nueva contraseña para acceder a RUEDALO.'
                : 'Ingresa tu correo y te enviaremos un enlace seguro para restablecer tu clave.'}
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            {success && (
              <div
                role="status"
                className="mt-4 rounded-lg border border-[#00B4D8]/40 bg-[#F0FDFA] px-3.5 py-2.5 text-xs text-[#0F1E36] flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-[#0086A8] shrink-0" />
                <span>{success}</span>
              </div>
            )}

            {isUpdateMode ? (
              <form onSubmit={handleUpdatePassword} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="new-password"
                    className="block text-xs font-medium text-[#0F1E36]"
                  >
                    Nueva contraseña
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="new-password"
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="confirm-password"
                    className="block text-xs font-medium text-[#0F1E36]"
                  >
                    Confirmar contraseña
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="confirm-password"
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] font-semibold text-sm transition-colors disabled:opacity-60"
                >
                  {loading ? 'Actualizando...' : 'Guardar nueva contraseña'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRequestReset} className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="reset-email"
                    className="block text-xs font-medium text-[#0F1E36]"
                  >
                    Correo electrónico
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="reset-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] rounded-xl bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36] font-semibold text-sm transition-colors disabled:opacity-60"
                >
                  {loading ? 'Enviando enlace...' : 'Enviar enlace de recuperación'}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export default function RecoverPasswordPage() {
  return (
    <Suspense fallback={null}>
      <RecoverPasswordContent />
    </Suspense>
  );
}
