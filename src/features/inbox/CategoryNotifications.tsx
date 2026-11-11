import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { usePathname } from 'expo-router';
import { useAppDataFields } from '../../state/AppData';
import { useScreenActive } from '../../hooks/useActivity';
import { useTheme } from '../../theme/ThemeProvider';
import { featureRpc, useFeatureRows } from '../useFeatureRows';
import { notificationMatchesLink, notificationOpened } from './categories';

interface Notice { id: string; url: string; created_at: string; read_at: string | null }
const Context = createContext<(path: string) => boolean>(() => false);
export const useCategoryNotifications = () => useContext(Context);

export function CategoryNotificationsProvider({ children }: { children: React.ReactNode }) {
  const { userId } = useAppDataFields(['userId']);
  const { rows: notices, hasSnapshot, error, updateRows } = useFeatureRows<Notice>('notification_inbox', { column: 'read_at', value: null });
  const path = usePathname();
  const active = useScreenActive();
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const visit = useRef({ active, path, userId, attempted: new Set<string>() });

  useEffect(() => {
    if (visit.current.active !== active || visit.current.path !== path || visit.current.userId !== userId) {
      visit.current = { active, path, userId, attempted: new Set() };
    }
    if (!active || !userId || !hasSnapshot || error) return;
    const key = (id: string) => `${userId}:${id}`;
    const matching = notices.filter(row => !row.read_at && notificationOpened(row.url, path));
    if (matching.some(row => pending.has(key(row.id)))) return;
    const { attempted } = visit.current;
    const rows = matching.filter(row => !attempted.has(key(row.id))).slice(0, 4);
    if (!rows.length) return;
    const keys = rows.map(row => key(row.id));
    keys.forEach(id => attempted.add(id));
    setPending(previous => new Set([...previous, ...keys]));
    void Promise.all(rows.map(async row => {
      try { await featureRpc('read_my_notifications', { p_id: row.id }, false); return row.id; }
      catch { return null; }
    })).then(ids => {
      // The read belongs to the account, even if the user already left the screen.
      // updateRows checks the current account before touching the cache.
      const read = new Set(ids.filter(Boolean));
      if (read.size) updateRows(values => values.filter(row => !read.has(row.id)));
      setPending(previous => {
        const next = new Set(previous);
        keys.forEach(id => next.delete(id));
        return next;
      });
    });
    // A failed read is retried on the next screen visit, never in a tight loop.
  }, [active, path, userId, notices, hasSnapshot, error, updateRows, pending]);
  return <Context.Provider value={link => notices.some(row => !row.read_at
    && !pending.has(`${userId}:${row.id}`) && notificationMatchesLink(row.url, link))}>{children}</Context.Provider>;
}

export function NotificationDot({ visible }: { visible: boolean }) {
  const { c } = useTheme();
  return visible ? <View accessibilityLabel="Novità da leggere" style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.primary, flexShrink: 0 }} /> : null;
}
