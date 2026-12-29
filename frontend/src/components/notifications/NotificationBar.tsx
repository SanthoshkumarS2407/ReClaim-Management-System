import { useState } from 'react';
import { Bell, CheckCheck, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { useNotifications } from '../../context/useNotifications';
import { ItemImage } from '../ui/ItemImage';

export function NotificationBar({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const {
    notifications,
    unreadCount,
    persistenceAvailable,
    socketConnected,
    loading,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
  } = useNotifications();
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="min-w-0 border border-swiss-black bg-white">
      <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6 sm:py-4">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Bell className="h-4 w-4 shrink-0 text-swiss-red" />
          <h2 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-swiss-black">
            Real-Time Notifications
          </h2>
          <span
            className={`border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
              unreadCount > 0
                ? 'border-swiss-red bg-swiss-red text-white'
                : 'border-swiss-line bg-swiss-surface text-swiss-muted'
            }`}
          >
            {unreadCount} Unread
          </span>
          <span className="font-mono text-[10px] uppercase text-swiss-muted">
            {socketConnected ? 'Socket: Live' : 'Socket: Polling Sync'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refreshNotifications()}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-swiss-black px-3 py-1.5 font-mono text-[11px] uppercase text-swiss-black hover:bg-swiss-surface disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>

          {unreadCount > 0 && persistenceAvailable && (
            <button
              type="button"
              onClick={() => void markAllAsRead()}
              className="inline-flex min-h-[38px] items-center gap-1.5 border border-swiss-black px-3 py-1.5 font-mono text-[11px] uppercase text-swiss-black hover:bg-swiss-surface"
            >
              <CheckCheck className="h-3.5 w-3.5 text-swiss-red" />
              <span>Mark All Read</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-swiss-black bg-swiss-black px-3 py-1.5 font-display text-[11px] font-semibold uppercase tracking-wider text-white hover:bg-swiss-red"
          >
            <span>{open ? 'Hide Feed' : `View Feed (${notifications.length})`}</span>
            {open ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {open && (
        <div className="space-y-3 border-t border-swiss-line bg-swiss-surface p-4 sm:p-5">
          {!persistenceAvailable && (
            <p className="break-words border border-swiss-red bg-white px-3 py-2 font-mono text-[11px] text-swiss-red">
              Notifications are saved via database fallback; run 20261222030000_notifications_and_claim_evidence.sql in Supabase SQL Editor to move them into public.notifications.
            </p>
          )}

          {notifications.length === 0 ? (
            <p className="font-mono text-xs text-swiss-muted">
              No notifications recorded yet. Real updates will appear automatically as matches, claims, and handovers progress.
            </p>
          ) : (
            <ul className="space-y-2">
              {notifications.map((item, idx) => {
                const meta = (item.metadata ?? {}) as Record<string, unknown>;
                const previewUrl =
                  typeof meta.previewUrl === 'string' && meta.previewUrl ? meta.previewUrl : null;
                const fullPreviewUrl =
                  typeof meta.fullPreviewUrl === 'string' && meta.fullPreviewUrl
                    ? meta.fullPreviewUrl
                    : previewUrl;
                const itemCategory =
                  typeof meta.itemCategory === 'string' ? meta.itemCategory : null;
                const itemTitle =
                  typeof meta.itemTitle === 'string' ? meta.itemTitle : item.title;
                const hasItemContext = Boolean(
                  previewUrl || itemCategory || item.entity_type === 'found_items' || item.entity_type === 'lost_items' || item.entity_type === 'matches' || item.entity_type === 'claims' || item.entity_type === 'handovers',
                );

                return (
                  <li
                    key={item.id ?? `${item.type}-${item.created_at}-${idx}`}
                    className={`flex flex-col gap-2 border p-3 sm:flex-row sm:items-center sm:justify-between ${
                      item.is_read
                        ? 'border-swiss-line bg-white text-swiss-muted'
                        : 'border-swiss-black bg-white text-swiss-black'
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      {hasItemContext && (
                        <ItemImage
                          src={previewUrl}
                          alt={itemTitle}
                          category={itemCategory}
                          titleHint={itemTitle}
                          compact
                          fit="contain"
                          zoomable={Boolean(fullPreviewUrl)}
                          fullUrls={fullPreviewUrl ? [fullPreviewUrl] : undefined}
                          lightboxTitle={itemTitle}
                          lightboxSubtitle={
                            typeof meta.itemReferenceCode === 'string'
                              ? `${item.type} · ${meta.itemReferenceCode}`
                              : item.type
                          }
                          className="h-12 w-12 shrink-0 border border-swiss-line bg-swiss-surface p-0.5"
                          emptyLabel="No img"
                        />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase text-swiss-red">
                            {item.type}
                          </span>
                          <span className="font-mono text-[10px] text-swiss-muted">
                            {new Date(item.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="font-display text-xs font-bold text-swiss-black break-words">
                          {item.title}
                        </p>
                        <p className="text-xs text-swiss-ink break-words">{item.message}</p>
                      </div>
                    </div>

                    {!item.is_read && item.id && persistenceAvailable && (
                      <button
                        type="button"
                        onClick={() => void markAsRead(item.id!)}
                        className="min-h-[36px] shrink-0 self-start border border-swiss-black px-2.5 py-1 font-mono text-[10px] uppercase text-swiss-black hover:bg-swiss-surface sm:self-center"
                      >
                        Mark Read
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
