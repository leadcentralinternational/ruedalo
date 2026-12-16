'use client';

import { useState, useEffect, Suspense } from 'react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { Chrome, Lock, Mail, ShieldCheck } from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';

function AdminLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlError = searchParams.get('error');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(
    urlError === 'not_admin'
      ? 'Acceso denegado: tu cuenta no está registrada en la tabla de administradores (users).'
      : urlError
        ? 'No se pudo completar el acceso administrativo.'
        : null
  );
  const [loading, setLoading] = useState(false);
  const [canBootstrap, setCanBootstrap] = useState(false);

  useEffect(() => {
    fetch('/api/auth/bootstrap-status')
      .then((res) => res.json())
      .then((data: { canBootstrap?: boolean }) => {
        setCanBootstrap(Boolean(data.canBootstrap));
      })
      .catch(() => {
        setCanBootstrap(false);
      });
  }, []);

  const handleGoogleAdminLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (oauthErr) throw oauthErr;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error iniciando con Google.');
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (signInErr || !data.user) {
        setError(signInErr?.message ?? 'Credenciales inválidas.');
        setLoading(false);
        return;
      }

      const { data: adminRow } = await supabase
        .from('users')
        .select('id, is_active')
        .eq('id', data.user.id)
        .maybeSingle();

      if (!adminRow || !adminRow.is_active) {
        await supabase.auth.signOut();
        setError('Acceso denegado: esta cuenta no pertenece a administradores (users).');
        setLoading(false);
        return;
      }

      router.push('/');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen grid place-items-center bg-[#F8FAFC] text-[#0F1E36] px-4 py-10">
      <div className="w-full max-w-[420px] bg-white border border-[#E2E8F0] rounded-2xl p-7 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-6">
          <Image
            src="/assets/aistudio/ruedalo_plano_2fbc8cad.png"
            alt="RUEDALO"
            width={132}
            height={30}
            priority
            className="h-7 w-auto object-contain"
          />
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-[#F1F5F9] text-[#2B4C7E]">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Backoffice</span>
          </span>
        </div>

        <h1 className="font-display text-xl font-bold text-[#0F1E36]">
          Acceso Administrativo
        </h1>
        <p className="mt-1 text-xs text-[#64748B] leading-relaxed">
          Panel operativo exclusivo para administradores registrados en{' '}
          <code className="font-mono text-[#0F1E36]">users</code>.
        </p>

        {canBootstrap && (
          <div className="mt-4 rounded-xl border border-[#00B4D8]/40 bg-[#F0FDFA] p-3.5 text-xs text-[#0F1E36] leading-relaxed">
            No hay administradores registrados aún. Inicia sesión con Google para
            crear el <strong>primer Superadmin</strong>.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleAdminLogin}
          disabled={loading}
          className={`mt-5 w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${
            canBootstrap
              ? 'bg-[#00B4D8] hover:bg-[#00A2C4] text-[#0F1E36]'
              : 'bg-white border border-[#CBD5E1] hover:border-[#0F1E36] text-[#0F1E36]'
          }`}
        >
          <Chrome className="w-4 h-4 text-[#2B4C7E]" aria-hidden="true" />
          <span>
            {canBootstrap
              ? 'Crear primer Superadmin con Google'
              : 'Ingresar con Google (Solo Admin)'}
          </span>
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-[#64748B]">
          <span className="h-px flex-1 bg-[#E2E8F0]" />
          <span>o con correo administrativo</span>
          <span className="h-px flex-1 bg-[#E2E8F0]" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-medium text-[#0F1E36]"
            >
              Correo administrativo
            </label>
            <div className="mt-1.5 relative">
              <Mail
                className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="admin-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@ruedalo.com"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-medium text-[#0F1E36]"
            >
              Contraseña
            </label>
            <div className="mt-1.5 relative">
              <Lock
                className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2B4C7E]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0F1E36] hover:bg-[#2B4C7E] text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {loading ? 'Verificando...' : 'Ingresar con correo'}
          </button>
        </form>
      </div>
    </main>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <AdminLoginContent />
    </Suspense>
  );
}
