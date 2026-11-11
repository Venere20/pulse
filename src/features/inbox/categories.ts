import { notificationPath } from '../../navigation/notificationPath';

export function notificationCategory(raw: unknown): string | null {
  const path = notificationPath(raw)?.split('?')[0];
  if (!path) return null;
  if (path === '/game' || path.startsWith('/play/')) return '/game';
  if (path.startsWith('/proposte/')) return '/proposte';
  if (path === '/meetings' || path === '/new-visit' || path.startsWith('/visit/')) return '/meetings';
  return path;
}

export function notificationMatchesLink(raw: unknown, link: string): boolean {
  const path = notificationPath(raw)?.split('?')[0];
  if (!path) return false;
  const category = notificationCategory(path);
  if (category === '/capsule' || category === '/canvas') return false;
  // Do not light up unrelated parent sections or derive news from unfinished tasks.
  return link === '/game' || link === '/proposte' || link === '/meetings' ? category === link : path === link;
}

/** A visit acknowledges its own notices and generic notices for the meetings list. */
export function notificationOpened(raw: unknown, currentPath: string): boolean {
  const target = notificationPath(raw)?.split('?')[0];
  const current = notificationPath(currentPath)?.split('?')[0];
  return !!target && !!current && (target === current
    || (target === '/meetings' && current.startsWith('/visit/')));
}
