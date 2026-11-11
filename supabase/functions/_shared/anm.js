// Official ordinary service, checked 2026-10-30. No invented intermediate departures.
const ANM_REFERENCES = {
  L1: { source: 'https://www.anm.it/s/linea-anm/a0YR200000TerNTMAZ/l1?language=it', verifiedAt: '2026-10-30' },
  L6: { source: 'https://www.anm.it/s/linea-anm/a0YR200000FxeqbMAB/l6?language=it', verifiedAt: '2026-10-30' },
};
const EARLY_CLOSE = {
  from: '2026-10-26', to: '2026-10-29',
  source: 'https://www.anm.it/s/notizia-home/a0gR200000SxtOXIAZ/metro-l1-dal-26-al-29-ottobre-anticipa-la-chiusura?language=it',
  verifiedAt: '2026-10-30',
};
const clean = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const station = value => {
  const name = clean(value);
  return /^PISCINOLA(?:SCAMPIA)?$/.test(name) ? 'PISCINOLA' : name;
};
const italianFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const parts = value => Object.fromEntries(italianFormatter.formatToParts(value).map(p => [p.type, p.value]));
function italianDay(value) { const p = parts(value); return `${p.year}-${p.month}-${p.day}`; }
function previousDay(day) { return new Date(Date.parse(day + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10); }
function weekday(day) { return new Date(day + 'T12:00:00Z').getUTCDay(); }
function localTime(day, minutes) {
  // Wall-clock conversion rather than 24h arithmetic: service crosses DST changes.
  const date = new Date(Date.parse(day + 'T12:00:00Z') + Math.floor(minutes / 1440) * 86400000).toISOString().slice(0, 10);
  minutes %= 1440;
  const hour = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const wall = Date.parse(date + 'T' + hour + ':00Z'); let instant = wall;
  for (let i = 0; i < 3; i++) {
    const p = parts(instant);
    instant += wall - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  }
  return instant;
}
function anmLine(leg) {
  if (leg.mode !== 'SUBWAY') return null;
  const agency = clean(leg.agencyName);
  if (!agency.includes('AZIENDANAPOLETANAMOBILITA') && agency !== 'ANM' && !/^it[-_]Campania[-_]ANM[_/]/i.test(String(leg.from?.stopId ?? ''))) return null;
  const name = [leg.routeShortName, leg.displayName].map(clean).find(x => /^(?:L|LINEA)?[16]$/.test(x));
  return name ? (name.endsWith('1') ? 'L1' : 'L6') : null;
}
function originOf(leg, line) {
  const origin = station(leg.tripFrom?.name), destination = station(leg.tripTo?.name ?? leg.headsign);
  const from = station(leg.from?.name);
  const starts = line === 'L1' ? ['PISCINOLA', 'CENTRODIREZIONALE'] : ['MOSTRA', 'MUNICIPIO'];
  if (starts.includes(origin)) return origin;
  if (starts.includes(destination)) return starts.find(x => x !== destination);
  if (starts.includes(from)) return from;
  return null;
}
function service(line, origin, day) {
  const extended = [5, 6].includes(weekday(day));
  const notice = line === 'L1' && day >= EARLY_CLOSE.from && day <= EARLY_CLOSE.to;
  // The ordinary page does not establish historical validity before verification.
  if (day < ANM_REFERENCES[line].verifiedAt && !notice) return null;
  const first = line === 'L6' ? 430 : origin === 'PISCINOLA' ? 360 : 375;
  const last = line === 'L6' ? ([0, 6].includes(weekday(day)) ? 890 : 1270)
    : notice ? (origin === 'PISCINOLA' ? 1255 : 1290)
    : extended ? (origin === 'PISCINOLA' ? 1520 : 1532)
    : origin === 'PISCINOLA' ? 1350 : 1380;
  return { day, first: localTime(day, first), last: localTime(day, last), extended: extended && !notice,
    reference: notice ? EARLY_CLOSE : ANM_REFERENCES[line] };
}
function windowAt(line, origin, instant) {
  const day = italianDay(instant);
  return [previousDay(day), day].map(d => service(line, origin, d)).find(s => s && instant >= s.first && instant <= s.last) ?? null;
}
function frequency(line, ready) {
  if (line === 'L6') return 20;
  const p = parts(ready), minute = Number(p.hour) * 60 + Number(p.minute);
  return minute >= 360 && minute < 1200 ? 10 : 14;
}
function corridorWarnings(leg, line, instant, origin, serviceWindow) {
  if (line !== 'L1' || !origin) return [];
  const window = serviceWindow ?? windowAt(line, origin, instant);
  if (!window?.extended) return [];
  const names = [leg.from?.name, leg.to?.name].map(clean);
  const notices = [];
  if (names.some(n => n.includes('MUSEO')) && instant >= localTime(window.day, 1395))
    notices.push('Corridoio Museo–Linea 2 chiuso dalle 23:15: verificare un collegamento esterno.');
  if (names.some(n => n.includes('MUNICIPIO')) && instant >= localTime(window.day, 1320))
    notices.push('Corridoio PORTO a Municipio chiuso dalle 22:00: verificare un accesso esterno.');
  return notices;
}
function checkAnm(leg, boarding) {
  const line = anmLine(leg);
  if (!line) return null;
  const origin = originOf(leg, line), notices = [], reference = ANM_REFERENCES[line];
  const originTime = Date.parse(leg.tripFrom?.scheduledDeparture ?? leg.tripFrom?.departure ?? '');
  const atOrigin = station(leg.from?.name) === origin;
  const scheduled = Date.parse(leg.scheduledStartTime ?? leg.from?.scheduledDeparture ?? '');
  const departure = Number.isFinite(originTime) ? originTime : atOrigin ? (Number.isFinite(scheduled) ? scheduled : boarding) : NaN;
  let blocked = false;
  if (!origin || !Number.isFinite(departure)) notices.push('Prima/ultima corsa ANM non verificabile per questa fermata intermedia.');
  else {
    const window = windowAt(line, origin, departure);
    if (!window) {
      const day = italianDay(departure), known = service(line, origin, day);
      if (!known) notices.push('Validità storica dell’orario ordinario ANM non verificata per questa data.');
      else { blocked = true; notices.push('Il passaggio del fornitore è fuori dall’orario ANM di partenza dal capolinea: verifica la corsa.'); }
    } else {
      if (window.reference === EARLY_CLOSE) notices.push('Applicato l’avviso ANM di chiusura anticipata del 26–29 ottobre 2026.');
      // L6 capolinea minute table is exact; never impose it on intermediate stops.
      if (line === 'L6') {
        const p = parts(departure);
        const reasons = [leg.from?.departureTimestampReason, leg.to?.arrivalTimestampReason];
        const live = leg.realTime === true && reasons.some(r => ['OBSERVED', 'PREDICTED', 'PROPAGATED'].includes(r)) && !reasons.includes('INCONSISTENT_RT');
        const hasScheduledOrigin = Number.isFinite(Date.parse(leg.tripFrom?.scheduledDeparture ?? '')) || Number.isFinite(scheduled);
        if (![10, 30, 50].includes(Number(p.minute)) && (hasScheduledOrigin || !live)) {
          blocked = true; notices.push('Partenza dal capolinea non coerente con i minuti ANM :10, :30, :50.');
        }
      }
      return { line, ...reference, reference: window.reference, frequencyMinutes: frequency(line, boarding), blocked,
        notices: [...notices, ...corridorWarnings(leg, line, boarding, origin, window), ...corridorWarnings({ ...leg, from: leg.to }, line, Date.parse(leg.endTime) || boarding, origin, window)] };
    }
  }
  return { line, ...reference, reference, frequencyMinutes: frequency(line, boarding), blocked, notices };
}
function closedAnmCorridor(leg, instant) {
  if (leg.mode !== 'WALK') return null;
  const names = [leg.from?.name, leg.to?.name, ...(Array.isArray(leg.steps) ? leg.steps.map(s => s.streetName) : [])].join(' ');
  // Do not mistake a street walk or a whole station for an explicitly named corridor.
  if (!/corridoio|passaggio interno|uscita porto/i.test(names)) return null;
  const museum = /museo/i.test(names) && /cavour|linea\s*2/i.test(names);
  const port = /municipio/i.test(names) && /porto/i.test(names);
  if (!museum && !port) return null;
  const p = parts(instant), day = italianDay(instant), serviceDay = Number(p.hour) < 6 ? previousDay(day) : day;
  const window = service('L1', 'PISCINOLA', serviceDay);
  if (!window?.extended || instant < localTime(serviceDay, museum ? 1395 : 1320)) return null;
  return { message: museum ? 'Il percorso usa il corridoio Museo–Linea 2 dopo le 23:15: serve un percorso esterno verificato.'
    : 'Il percorso usa il corridoio PORTO a Municipio dopo le 22:00: serve un percorso esterno verificato.', reference: ANM_REFERENCES.L1 };
}
function estimateAnm(leg, ready, rideSeconds) {
  const line = anmLine(leg), origin = line && originOf(leg, line);
  const failed = message => ({ available: false, message, reference: line ? ANM_REFERENCES[line] : null });
  if (!line || !origin) return failed('Manca una direzione ANM verificabile: non posso stimare il passaggio.');
  if (!Number.isFinite(rideSeconds) || rideSeconds <= 0) return failed('Durata a bordo mancante: la frequenza non permette di ricostruirla.');
  const atOrigin = station(leg.from?.name) === origin;
  const today = service(line, origin, italianDay(ready));
  const window = windowAt(line, origin, ready) ?? (line === 'L6' && atOrigin && today && ready < today.first ? today : null);
  if (!window) return failed('Servizio ANM fuori orario o validità storica non verificata.');
  let departure;
  const interval = frequency(line, ready);
  if (line === 'L6' && atOrigin) {
    departure = Math.max(window.first, Math.ceil(ready / 60000) * 60000);
    while (departure <= window.last && ![10, 30, 50].includes(Number(parts(departure).minute))) departure += 60000;
  } else departure = ready + interval * 60000;
  // A frequency is not a promise that another train still exists at closing time.
  if (departure > window.last || (!(line === 'L6' && atOrigin) && departure + interval * 60000 > window.last))
    return failed('Vicino all’ultima corsa la frequenza non garantisce un altro passaggio: verifica l’orario.');
  return { available: true, departure, end: departure + rideSeconds * 1000, waitSeconds: (departure - ready) / 1000,
    frequencyMinutes: interval, reference: window.reference,
    kind: line === 'L6' && atOrigin ? 'official-terminal' : 'frequency',
    notices: [...(window.reference === EARLY_CLOSE ? ['Applicato l’avviso ANM del 26–29 ottobre 2026.'] : []),
      ...corridorWarnings(leg, line, departure, origin, window), ...corridorWarnings({ ...leg, from: leg.to }, line, departure + rideSeconds * 1000, origin, window)] };
}
export { ANM_REFERENCES, anmLine, italianDay, checkAnm, estimateAnm, closedAnmCorridor };
