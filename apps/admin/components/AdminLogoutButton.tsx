'use client';

import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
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
      className="min-h-[38px] px-3 py-2 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#0F1E36] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
      title="Cerrar sesión administrativa"
    >
      <LogOut className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
      <span className="hidden sm:inline">Salir</span>
    </button>
  );
}
