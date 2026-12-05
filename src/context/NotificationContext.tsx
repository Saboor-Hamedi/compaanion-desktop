import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useTheme } from './ThemeContext.tsx';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  tone: ToastTone;
}

interface NotificationContextValue {
  toasts: ToastItem[];
  notify: (title: string, message?: string, tone?: ToastTone, force?: boolean) => void;
  dismiss: (id: string) => void;
}

const NotificationContext = createContext<NotificationContextValue>({
  toasts: [],
  notify: () => {},
  dismiss: () => {},
});

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { preferences, triggerTactile } = useTheme();
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (title: string, message?: string, tone: ToastTone = 'info', force = false) => {
      if (!force && tone !== 'error' && !preferences.notificationsEnabled) {
        return;
      }
      triggerTactile();
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [{ id, title, message, tone }, ...prev].slice(0, 3));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    [preferences.notificationsEnabled, triggerTactile]
  );

  const value = useMemo(
    () => ({ toasts, notify, dismiss }),
    [toasts, notify, dismiss]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
