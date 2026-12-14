'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Check } from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';

interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body: string;
  link_url: string | null;
  read_at: string | null;
  created_at: string;
}

export default function NotificationBell({ userId }: { userId: string }) {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = createBrowserSupabaseClient();

    const load = async () => {
      const { data } = await supabase
        .from('notifications')
        .select('id, type, title, body, link_url, read_at, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(15);

      if (active && data) {
        setItems(data as NotificationRow[]);
      }
    };

    void load();

    const channel = supabase
      .channel(`notifications-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          void load();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  const unreadCount = items.filter((n) => !n.read_at).length;

  const markAsRead = async (id: string) => {
    const now = new Date().toISOString();
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: now } : n)));
    const supabase = createBrowserSupabaseClient();
    await supabase.from('notifications').update({ read_at: now }).eq('id', id);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Notificaciones"
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#0F1E36] transition-colors"
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#00B4D8] text-[#0F1E36] text-[10px] font-bold flex items-center justify-center">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl border border-[#E2E8F0] bg-white shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0F1E36]">
              Notificaciones
            </span>
            <span className="text-[11px] text-[#64748B]">
              {unreadCount} sin leer
            </span>
          </div>

          {items.length === 0 ? (
            <p className="px-4 py-6 text-xs text-center text-[#64748B]">
              Aún no tienes notificaciones.
            </p>
          ) : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-[#E2E8F0]">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={`px-4 py-3 text-xs ${
                    item.read_at ? 'bg-white' : 'bg-[#F0FDFA]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-[#0F1E36]">{item.title}</p>
                    {!item.read_at && (
                      <button
                        type="button"
                        onClick={() => void markAsRead(item.id)}
                        title="Marcar como leída"
                        className="text-[#0086A8] hover:text-[#0F1E36] shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[#64748B] leading-relaxed">{item.body}</p>
                  {item.link_url && (
                    <Link
                      href={item.link_url}
                      onClick={() => setOpen(false)}
                      className="mt-1.5 inline-block text-[11px] font-semibold text-[#2B4C7E] hover:underline"
                    >
                      Ver detalle →
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
