'use client';

import { useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck } from 'lucide-react';
import { useNotifications, type NotificationRow } from '@/components/NotificationsProvider';

function formatRelativeTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Ahora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Hace ${diffHr} h`;
  const diffDays = Math.floor(diffHr / 24);
  return `Hace ${diffDays} d`;
}

export default function NotificationBell({ userId: _userId }: { userId?: string }) {
  const {
    items,
    unreadCount,
    realtimeConnected,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
    openNotification,
  } = useNotifications();

  const [open, setOpen] = useState(false);
  const [filterTab, setFilterTab] = useState<'unread' | 'all'>('unread');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    void refreshNotifications();

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open, refreshNotifications]);

  const displayedItems: NotificationRow[] =
    filterTab === 'unread' ? items.filter((n) => !n.read_at) : items;

  const handleSelectItem = async (item: NotificationRow) => {
    setOpen(false);
    await openNotification(item);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notificaciones${unreadCount > 0 ? ` (${unreadCount} sin leer)` : ''}`}
        aria-expanded={open}
        className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#0F1E36] transition-colors"
      >
        <Bell className="w-4 h-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#00B4D8] text-[#0F1E36] text-[10px] font-bold flex items-center justify-center shadow-xs">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[92vw] rounded-xl border border-[#E2E8F0] bg-white shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#0F1E36]">
                Notificaciones
              </span>
              <span
                title={realtimeConnected ? 'Conectado en tiempo real' : 'Sincronización automática'}
                className={`w-1.5 h-1.5 rounded-full ${
                  realtimeConnected ? 'bg-[#00B4D8]' : 'bg-[#CBD5E1]'
                }`}
              />
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0086A8] hover:text-[#0F1E36] transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Marcar todas</span>
              </button>
            )}
          </div>

          <div className="px-3 py-2 border-b border-[#F1F5F9] bg-[#F8FAFC] flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterTab('unread')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                filterTab === 'unread'
                  ? 'bg-white text-[#0F1E36] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              Sin leer ({unreadCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                filterTab === 'all'
                  ? 'bg-white text-[#0F1E36] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B] hover:text-[#0F1E36]'
              }`}
            >
              Historial ({items.length})
            </button>
          </div>

          {displayedItems.length === 0 ? (
            <p className="px-4 py-7 text-xs text-center text-[#64748B]">
              {filterTab === 'unread'
                ? 'No tienes notificaciones pendientes.'
                : 'Aún no tienes notificaciones registradas.'}
            </p>
          ) : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-[#E2E8F0]">
              {displayedItems.map((item) => {
                const isUnread = !item.read_at;
                return (
                  <li
                    key={item.id}
                    onClick={() => void handleSelectItem(item)}
                    className={`px-4 py-3 text-xs cursor-pointer transition-colors ${
                      isUnread
                        ? 'bg-[#F0FDFA] hover:bg-[#E6F9FD]/70'
                        : 'bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-[#0F1E36] leading-snug">
                        {item.title}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] text-[#94A3B8] whitespace-nowrap">
                          {formatRelativeTime(item.created_at)}
                        </span>
                        {isUnread && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void markAsRead(item.id);
                            }}
                            title="Marcar como leída"
                            className="text-[#0086A8] hover:text-[#0F1E36] shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="mt-1 text-[#64748B] leading-relaxed">{item.body}</p>
                    {item.link_url && (
                      <span className="mt-1.5 inline-block text-[11px] font-semibold text-[#2B4C7E] hover:underline">
                        Ver detalle →
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
