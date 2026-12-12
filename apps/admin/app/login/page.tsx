'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserSupabaseClient } from '@ruedalo/db';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
      <form
        onSubmit={handleSubmit}
        style={{
          width: '100%',
          maxWidth: 400,
          background: '#121a2e',
          border: '1px solid #273454',
          borderRadius: 14,
          padding: '2rem',
        }}
      >
        <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Backoffice Admin</h1>
        <p style={{ margin: '0.35rem 0 1.5rem', fontSize: '0.85rem', color: '#94a3b8' }}>
          Acceso exclusivo para operadores registrados en <code>admin_users</code>.
        </p>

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
            background: '#38bdf8',
            color: '#0b1020',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {loading ? 'Verificando...' : 'Ingresar al Backoffice'}
        </button>
      </form>
    </main>
  );
}
