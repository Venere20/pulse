import type { DraftStorage } from '../../services/drafts/core';

/** Device-local preference. It is never included in shared drafts or backups. */
export function createPersonalPauseState(storage: DraftStorage) {
  const cache = new Map<string, boolean>();
  const listeners = new Set<() => void>();
  const key = (owner: string) => `android-personal-pause:${encodeURIComponent(owner)}`;
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    read(owner: string) {
      if (!owner) return false;
      if (!cache.has(owner)) {
        try { cache.set(owner, storage.getItem(key(owner)) === 'on'); }
        catch { cache.set(owner, false); }
      }
      return cache.get(owner)!;
    },
    write(owner: string, active: boolean) {
      if (!owner) throw Error('Accedi prima di cambiare la pausa personale.');
      storage.setItem(key(owner), active ? 'on' : 'off');
      cache.set(owner, active);
      listeners.forEach(listener => listener());
    },
  };
}

export const personalPauseAllows = (path: string) => ['/', '/umore', '/play/daily', '/play/wyr'].includes(path);
