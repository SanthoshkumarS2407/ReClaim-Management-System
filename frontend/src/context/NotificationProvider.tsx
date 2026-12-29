import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { SOCKET_URL } from '../lib/api';
import { getStoredSession } from '../lib/authStorage';
import {
  fetchNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from '../lib/operationsApi';
import { NotificationRecord } from '../types/operations';
import { NotificationContext } from './notificationContext';
import { useAuth } from './useAuth';

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, profile } = useAuth();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [persistenceAvailable, setPersistenceAvailable] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [lastOpsSignalAt, setLastOpsSignalAt] = useState(0);
  const [loading, setLoading] = useState(false);

  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated || !getStoredSession()?.accessToken) {
      return;
    }
    setLoading(true);
    try {
      const res = await fetchNotifications({ limit: 30 });
      setNotifications(res.items);
      setUnreadCount(res.unreadCount);
      setPersistenceAvailable(res.persistenceAvailable);
    } catch {
      // Ignore silent background polling issues; HTTP errors surface in main views.
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !profile) {
      return;
    }

    const session = getStoredSession();
    if (!session?.accessToken) {
      return;
    }

    let active = true;
    const initialLoad = async () => {
      try {
        const res = await fetchNotifications({ limit: 30 });
        if (active) {
          setNotifications(res.items);
          setUnreadCount(res.unreadCount);
          setPersistenceAvailable(res.persistenceAvailable);
        }
      } catch {
        // Ignore silent background polling failure.
      }
    };
    void initialLoad();

    const socket: Socket = io(SOCKET_URL, {
      auth: { token: session.accessToken },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });

    socket.on('connect', () => {
      setSocketConnected(true);
      void refreshNotifications();
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('notification:new', (payload: {
      id: string | null;
      type: NotificationRecord['type'];
      title: string;
      message: string;
      entityType: string | null;
      entityId: string | null;
      metadata: Record<string, unknown>;
      isRead: boolean;
      createdAt: string;
    }) => {
      const incoming: NotificationRecord = {
        id: payload.id,
        type: payload.type,
        title: payload.title,
        message: payload.message,
        entity_type: payload.entityType,
        entity_id: payload.entityId,
        metadata: payload.metadata ?? {},
        is_read: payload.isRead ?? false,
        created_at: payload.createdAt ?? new Date().toISOString(),
      };
      setNotifications((prev) => {
        if (incoming.id && prev.some((n) => n.id === incoming.id)) {
          return prev;
        }
        return [incoming, ...prev.slice(0, 29)];
      });
      setUnreadCount((prev) => prev + 1);
      setLastOpsSignalAt(Date.now());
    });

    socket.on('operations:updated', () => {
      setLastOpsSignalAt(Date.now());
    });

    return () => {
      active = false;
      socket.disconnect();
      setSocketConnected(false);
    };
  }, [isAuthenticated, profile, refreshNotifications]);

  const markAsRead = useCallback(async (id: string) => {
    await markNotificationAsRead(id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  const markAllAsRead = useCallback(async () => {
    await markAllNotificationsAsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  }, []);

  const value = useMemo(
    () => ({
      notifications: isAuthenticated ? notifications : [],
      unreadCount: isAuthenticated ? unreadCount : 0,
      persistenceAvailable,
      socketConnected: isAuthenticated ? socketConnected : false,
      lastOpsSignalAt,
      loading,
      refreshNotifications,
      markAsRead,
      markAllAsRead,
    }),
    [
      isAuthenticated,
      notifications,
      unreadCount,
      persistenceAvailable,
      socketConnected,
      lastOpsSignalAt,
      loading,
      refreshNotifications,
      markAsRead,
      markAllAsRead,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
