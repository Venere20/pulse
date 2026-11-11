export interface RoutePlace {
  name: string;
  lat: number;
  lon: number;
  subtitle?: string;
  stay: number;
  kind?: 'STOP' | 'PLACE' | 'ADDRESS';
  providerId?: string;
  category?: string;
  modes?: string[];
}
export interface RouteOption {
  meters: number | null;
  seconds: number | null;
  start: string;
  end: string | null;
  complete: boolean;
  uncertain: boolean;
  cancelled?: boolean;
  checkedAt?: string | null;
  archived?: boolean;
  scheduleBasis?: { kind: 'current-estimate'; requestedTime: string; serviceTime: string; serviceDay: string; serverDay: string };
  legs: {
    label: string;
    mode?: string;
    line?: string;
    from?: string;
    to?: string;
    start?: string | null;
    end?: string | null;
    seconds?: number | null;
    timingSource?: string;
    frequencyMinutes?: number;
  }[];
  timing?: {
    complete: boolean;
    status: 'scheduled' | 'estimated' | 'realtime';
    walkingSeconds: number;
    waitingSeconds: number;
    initialWaitSeconds: number;
    transferWaitSeconds: number;
    aboardSeconds: number;
    totalSeconds: number | null;
    transfers: number;
    messages: string[];
    references: { source: string; verifiedAt: string }[];
  };
}
export function scheduleContinuation(option: RouteOption, next: number): string | undefined {
  const basis=option.scheduleBasis;
  if(!basis||!Number.isFinite(Date.parse(basis.requestedTime))||!Number.isFinite(Date.parse(basis.serviceTime))||!Number.isFinite(next))return;
  return new Date(Date.parse(basis.serviceTime)+next-Date.parse(basis.requestedTime)).toISOString();
}
export const excessiveRouteWait = (option: RouteOption) => option.timing ? option.timing.waitingSeconds > 86400 : (option.seconds ?? 0) > 86400;
export function routeDuration(seconds: number | null | undefined) {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return 'Da verificare';
  const rounded = Math.round(seconds), minutes = Math.floor(rounded / 60), rest = rounded % 60;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}
export function routeClock(instant: string | null | undefined, selectedDay: string) {
  if (!instant || !Number.isFinite(Date.parse(instant))) return '—';
  const date = new Date(instant), parts = Object.fromEntries(new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date).map(p => [p.type, p.value]));
  const clock = date.toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
  return `${parts.year}-${parts.month}-${parts.day}` === selectedDay ? clock : `${parts.day}/${parts.month} ${clock}`;
}
export function placeLabel(place: RoutePlace) {
  return [place.name, place.category, place.subtitle || (!place.category ? 'Luogo trovato' : '')].filter(Boolean).join(' · ');
}
