'use client';

import { useRouter } from 'next/navigation';
import { createBrowserSupabaseClient } from '@ruedalo/db';

export default function AdminLogoutButton() {
  const router = useRouter();

  const handleLogout = async () => {
    try {
      const supabase = createBrowserSupabaseClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore
    }
    router.push('/login');
    router.refresh();
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      style={{
        fontSize: '0.8rem',
        color: '#fda4af',
        background: 'rgba(251,113,133,0.12)',
        border: '1px solid rgba(251,113,133,0.35)',
        borderRadius: '8px',
        padding: '0.35rem 0.8rem',
        cursor: 'pointer',
        fontWeight: 600,
      }}
    >
      Cerrar sesión
    </button>
  );
}
