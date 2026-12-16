'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';
import { Bell, X } from 'lucide-react';
import { createBrowserSupabaseClient } from '@ruedalo/db';
import { useAuthContext } from '@/components/AuthProvider';

export interface NotificationRow {
  id: string;
  user_id?: string;
  type: string;
  title: string;
  body: string;
  link_url: string | null;
  read_at: string | null;
  created_at: string;
}

interface NotificationsContextValue {
  items: NotificationRow[];
  unreadCount: number;
  lastEventTick: number;
  lastNotification: NotificationRow | null;
  realtimeConnected: boolean;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  openNotification: (item: NotificationRow) => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { user } = useAuthContext();
  const userId = user?.id ?? null;

  const [items, setItems] = useState<NotificationRow[]>([]);
  const [lastEventTick, setLastEventTick] = useState(0);
  const [lastNotification, setLastNotification] = useState<NotificationRow | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [toastItem, setToastItem] = useState<NotificationRow | null>(null);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showLiveToast = useCallback((row: NotificationRow) => {
    setToastItem(row);
    setLastNotification(row);
    setLastEventTick((t) => t + 1);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastItem((current) => (current?.id === row.id ? null : current));
    }, 8000);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!userId) return;
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase
        .from('notifications')
        .select('id, user_id, type, title, body, link_url, read_at, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(25);

      if (error || !data) return;
      const rows = data as NotificationRow[];

      if (initializedRef.current) {
        // Detectar notificaciones nuevas que hayan llegado durante una desconexión/poll
        const newlyArrived = rows.find(
          (r) => !r.read_at && !knownIdsRef.current.has(r.id)
        );
        if (newlyArrived) {
          showLiveToast(newlyArrived);
        }
      }

      rows.forEach((r) => knownIdsRef.current.add(r.id));
      initializedRef.current = true;
      setItems(rows);
    } catch {
      // Silencioso si hay caída temporal de red
    }
  }, [userId, showLiveToast]);

  useEffect(() => {
    knownIdsRef.current = new Set();
    initializedRef.current = false;
    setToastItem(null);

    if (!userId) {
      setItems([]);
      setRealtimeConnected(false);
      return;
    }

    let active = true;
    const supabase = createBrowserSupabaseClient();

    void refreshNotifications();

    const channel = supabase
      .channel(`user-notifications-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (!active) return;
          const inserted = payload.new as NotificationRow | undefined;
          if (!inserted?.id) {
            void refreshNotifications();
            return;
          }
          const isNew = !knownIdsRef.current.has(inserted.id);
          knownIdsRef.current.add(inserted.id);
          setItems((prev) => {
            const withoutDup = prev.filter((item) => item.id !== inserted.id);
            return [inserted, ...withoutDup].slice(0, 25);
          });
          if (isNew) {
            showLiveToast(inserted);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (!active) return;
          const updated = payload.new as NotificationRow | undefined;
          if (!updated?.id) return;
          setItems((prev) =>
            prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (!active) return;
          const oldRow = payload.old as { id?: string } | undefined;
          if (!oldRow?.id) return;
          setItems((prev) => prev.filter((item) => item.id !== oldRow.id));
        }
      )
      .subscribe((status) => {
        if (!active) return;
        setRealtimeConnected(status === 'SUBSCRIBED');
        if (status === 'SUBSCRIBED') {
          void refreshNotifications();
        }
      });

    // Capas de resiliencia: sincronizar al volver a la pestaña, foco, reconexión y poll ligero
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshNotifications();
      }
    };
    const handleOnline = () => {
      void refreshNotifications();
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);

    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshNotifications();
      }
    }, 25_000);

    return () => {
      active = false;
      clearInterval(pollInterval);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
      void supabase.removeChannel(channel);
    };
  }, [userId, refreshNotifications, showLiveToast]);

  const markAsRead = useCallback(async (id: string) => {
    const now = new Date().toISOString();
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: now } : n)));
    try {
      const supabase = createBrowserSupabaseClient();
      await supabase.from('notifications').update({ read_at: now }).eq('id', id);
    } catch {
      // Ignore network hiccup
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    if (!userId) return;
    const now = new Date().toISOString();
    setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: now })));
    try {
      const supabase = createBrowserSupabaseClient();
      await supabase
        .from('notifications')
        .update({ read_at: now })
        .eq('user_id', userId)
        .is('read_at', null);
    } catch {
      // Ignore network hiccup
    }
  }, [userId]);

  const openNotification = useCallback(
    async (item: NotificationRow) => {
      await markAsRead(item.id);
      setToastItem((current) => (current?.id === item.id ? null : current));
      setLastEventTick((t) => t + 1);

      if (item.link_url) {
        const hashIdx = item.link_url.indexOf('#');
        const targetId = hashIdx !== -1 ? item.link_url.slice(hashIdx + 1) : null;
        router.push(item.link_url);
        if (targetId) {
          setTimeout(() => {
            document
              .getElementById(targetId)
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 300);
        }
      }
    },
    [markAsRead, router]
  );

  const unreadCount = useMemo(
    () => items.filter((n) => !n.read_at).length,
    [items]
  );

  const value = useMemo<NotificationsContextValue>(
    () => ({
      items,
      unreadCount,
      lastEventTick,
      lastNotification,
      realtimeConnected,
      refreshNotifications,
      markAsRead,
      markAllAsRead,
      openNotification,
    }),
    [
      items,
      unreadCount,
      lastEventTick,
      lastNotification,
      realtimeConnected,
      refreshNotifications,
      markAsRead,
      markAllAsRead,
      openNotification,
    ]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}

      {/* Toast flotante en vivo cuando llega una nueva notificación */}
      {toastItem && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[60] w-[min(360px,calc(100vw-2rem))] rounded-xl border border-[#00B4D8]/40 bg-white shadow-[0_18px_40px_-14px_rgba(15,30,54,0.28)] p-4 animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#00B4D8]/15 text-[#0086A8] flex items-center justify-center shrink-0 mt-0.5">
              <Bell className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-bold text-[#0F1E36] leading-snug">
                  {toastItem.title}
                </p>
                <button
                  type="button"
                  onClick={() => setToastItem(null)}
                  aria-label="Cerrar notificación"
                  className="text-[#94A3B8] hover:text-[#0F1E36] shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1 text-xs text-[#64748B] leading-relaxed line-clamp-3">
                {toastItem.body}
              </p>
              <div className="mt-2.5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void openNotification(toastItem)}
                  className="text-xs font-semibold text-[#0086A8] hover:text-[#0F1E36] hover:underline"
                >
                  {toastItem.link_url ? 'Ver detalle →' : 'Marcar como leída'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications debe usarse dentro de <NotificationsProvider>.');
  }
  return ctx;
}
