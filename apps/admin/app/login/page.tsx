'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createBrowserSupabaseClient } from '@ruedalo/db';

function AdminLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlError = searchParams.get('error');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(
    urlError === 'not_admin'
      ? 'Acceso denegado: tu cuenta de Google no está registrada en admin_users.'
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
        .from('admin_users')
        .select('id, is_active')
        .eq('id', data.user.id)
        .maybeSingle();

      if (!adminRow || !adminRow.is_active) {
        await supabase.auth.signOut();
        setError('Acceso denegado: esta cuenta no pertenece a admin_users.');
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
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: '#0b1020',
        color: '#e6ecf8',
        padding: '1.5rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#121a2e',
          border: '1px solid #273454',
          borderRadius: 14,
          padding: '2rem',
        }}
      >
        <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Backoffice Admin</h1>
        <p style={{ margin: '0.35rem 0 1.25rem', fontSize: '0.85rem', color: '#94a3b8' }}>
          Acceso exclusivo para operadores registrados en <code>admin_users</code>.
        </p>

        {canBootstrap && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.85rem',
              borderRadius: 8,
              background: 'rgba(56,189,248,0.12)',
              border: '1px solid rgba(56,189,248,0.35)',
              color: '#bae6fd',
              fontSize: '0.82rem',
              lineHeight: 1.45,
            }}
          >
            No hay administradores registrados todavía en la base de datos.
            Inicia sesión con Google para registrar el <strong>primer Superadmin</strong>.
          </div>
        )}

        {error && (
          <div
            role="alert"
            style={{
              marginBottom: '1rem',
              padding: '0.75rem',
              borderRadius: 8,
              background: 'rgba(251,113,133,0.12)',
              border: '1px solid rgba(251,113,133,0.35)',
              color: '#fda4af',
              fontSize: '0.82rem',
            }}
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleAdminLogin}
          disabled={loading}
          style={{
            width: '100%',
            padding: '0.75rem',
            borderRadius: 8,
            border: '1px solid #334155',
            background: canBootstrap ? '#38bdf8' : '#1e293b',
            color: canBootstrap ? '#0b1020' : '#f8fafc',
            fontWeight: 700,
            cursor: 'pointer',
            marginBottom: '1.25rem',
          }}
        >
          {canBootstrap
            ? 'Crear primer Superadmin con Google'
            : 'Ingresar con Google (Solo Admin)'}
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            marginBottom: '1.25rem',
            color: '#64748b',
            fontSize: '0.75rem',
          }}
        >
          <span style={{ flex: 1, height: 1, background: '#1e293b' }} />
          <span>o con correo administrativo</span>
          <span style={{ flex: 1, height: 1, background: '#1e293b' }} />
        </div>

        <form onSubmit={handleSubmit}>
          <label style={{ display: 'block', fontSize: '0.82rem', marginBottom: '0.35rem' }}>
            Correo administrativo
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@rentalo.com"
            style={{
              width: '100%',
              padding: '0.65rem 0.75rem',
              borderRadius: 8,
              border: '1px solid #334155',
              background: '#0f172a',
              color: '#fff',
              marginBottom: '1rem',
            }}
          />

          <label style={{ display: 'block', fontSize: '0.82rem', marginBottom: '0.35rem' }}>
            Contraseña
          </label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            style={{
              width: '100%',
              padding: '0.65rem 0.75rem',
              borderRadius: 8,
              border: '1px solid #334155',
              background: '#0f172a',
              color: '#fff',
              marginBottom: '1.25rem',
            }}
          />

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '0.75rem',
              borderRadius: 8,
              border: 'none',
              background: '#334155',
              color: '#fff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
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
