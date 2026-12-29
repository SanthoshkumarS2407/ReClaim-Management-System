import { createContext } from 'react';
import { NotificationRecord } from '../types/operations';

export interface NotificationContextValue {
  notifications: NotificationRecord[];
  unreadCount: number;
  persistenceAvailable: boolean;
  socketConnected: boolean;
  lastOpsSignalAt: number;
  loading: boolean;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
}

export const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined,
);
