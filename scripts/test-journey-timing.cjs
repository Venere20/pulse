const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const { loadRouting } = require('./helpers/load-routing.cjs');
const M = loadRouting(), A = loadRouting('supabase/functions/_shared/anm.js');
const at = (day, hour) => M.romeInstant(day, hour);
let cases = 0;
function test(name, fn) { fn(); cases++; console.log('PASS ' + name); }
// Synthetic geometry used only to make completeness independently testable.
function polyline(points) { let a = 0, b = 0; return points.map(([lat, lon]) => {
  const x = Math.round(lat * 1e5), y = Math.round(lon * 1e5);
  const enc = n => { n = n < 0 ? ~(n << 1) : n << 1; let s = ''; while (n >= 32) { s += String.fromCharCode((32 | (n & 31)) + 63); n >>>= 5; } return s + String.fromCharCode(n + 63); };
  const s = enc(x - a) + enc(y - b); a = x; b = y; return s;
}).join(''); }
function leg(mode, start, seconds, extra = {}) {
  return { mode, startTime: start, endTime: start ? new Date(Date.parse(start) + seconds * 1000).toISOString() : null,
    duration: seconds, scheduled: true, realTime: false,
    from: { name: 'Partenza', lat: 40.85, lon: 14.25 }, to: { name: 'Arrivo', lat: 40.852, lon: 14.252 },
    distance: mode === 'WALK' ? 180 : undefined,
    legGeometry: { points: polyline([[40.85, 14.25], [40.851, 14.251], [40.852, 14.252]]), precision: 5 }, ...extra };
}
function metro(line = 'L1', from = 'PISCINOLA', to = 'CENTRO DIREZIONALE', extra = {}) {
  return leg('SUBWAY', null, 600, { scheduled: false, routeShortName: line, agencyName: 'Azienda Napoletana Mobilità',
    from: { name: from }, to: { name: to }, tripFrom: { name: line === 'L1' ? 'PISCINOLA' : 'MUNICIPIO' }, tripTo: { name: to }, ...extra });
}
function normalize(legs, day = '2026-10-31', hour = '08:00', mode = 'train') {
  return M.normalize({ direct: [], itineraries: [{ legs }] }, {
    preset: 'shared', direction: 'out', mode, requestedTime: at(day, hour),
    from: { name: 'S. Marcellino-Frignano' }, to: { name: 'Napoli Centrale' },
  });
}
function estimate(raw, day, hour) { return A.estimateAnm(raw, Date.parse(at(day, hour)), raw.duration); }
test('Search distinguishes the homonym, railway stop, metro stop and address; preserves IDs', () => {
  const raw = [
    { name: 'Napoli Centrale', type: 'PLACE', id: 'node/4128548532', lat: 40.844, lon: 14.225, category: 'pub_16' },
    { name: 'NAPOLI CENTRALE', type: 'STOP', id: 'it-trenitalia_09218:station', lat: 40.852, lon: 14.272, modes: ['REGIONAL_RAIL'], areas: [{ name: 'Napoli', adminLevel: 8 }] },
    { name: 'GARIBALDI', type: 'STOP', id: 'it-Campania-ANM_6351', lat: 40.852, lon: 14.272, modes: ['SUBWAY'] },
    { name: 'Piazza Garibaldi', type: 'ADDRESS', lat: 40.85, lon: 14.27 },
  ];
  const railway = M.lookupPlaces(raw, 'train');
  assert.equal(railway[0].providerId, 'it-trenitalia_09218:station');
  assert.equal(railway[0].category, 'Stazione ferroviaria'); assert.equal(railway[0].subtitle, 'Napoli');
  assert.equal(railway.find(p => p.kind === 'PLACE').category, 'Locale');
  assert.equal(M.lookupPlaces(raw, 'metro')[0].category, 'Fermata metro');
  assert.throws(() => M.checkedPlace({ name: 'Invalid', lat: 40, lon: 14, kind: 'STOP', providerId: 'bad\nid' }));
});
test('URL uses stop IDs, exact date, strict train/metro modes; old coordinates remain accepted', () => {
  const base = { preset: 'shared', direction: 'out', mode: 'train', day: '2026-10-31', hour: '08:00',
    from: { name: 'S.MARCELLINO FRIGNANO', kind: 'STOP', providerId: 'it-trenitalia_09005', lat: 40.99, lon: 14.17 },
    to: { name: 'NAPOLI CENTRALE', kind: 'STOP', providerId: 'it-trenitalia_09218:station', lat: 40.85, lon: 14.27 } };
  const url = M.planUrl(M.validate(base));
  assert.equal(url.searchParams.get('fromPlace'), base.from.providerId); assert.equal(url.searchParams.get('toPlace'), base.to.providerId);
  assert.equal(url.searchParams.get('time'), '2026-10-31T07:00:00.000Z');
  assert.ok(!url.searchParams.get('transitModes').split(',').includes('SUBWAY'));
  assert.ok(url.searchParams.get('transitModes').includes('SUBURBAN'));
  assert.equal(M.planUrl(M.validate({ ...base, mode: 'metro' })).searchParams.get('transitModes'), 'SUBWAY');
  assert.equal(M.planUrl(M.validate({ ...base, from: { name: 'Legacy', lat: 40.99, lon: 14.17 } })).searchParams.get('fromPlace'), '40.99,14.17');
});
test('Reject mixed train/metro even if provider ignores requested modes', () => {
  const rail = leg('REGIONAL_RAIL', at('2026-10-31', '08:16'), 2100), sub = metro();
  assert.equal(normalize([rail, sub]).options.length, 0);
  assert.equal(normalize([rail], undefined, undefined, 'metro').options.length, 0);
  assert.equal(normalize([leg('SUBURBAN', rail.startTime, 2100)]).options.length, 1);
});
test('Readiness at 08:00, train 08:16–08:51: 35 aboard, 16 waiting, 51 total; no fixed 30 minutes', () => {
  const option = normalize([leg('REGIONAL_RAIL', at('2026-10-31', '08:16'), 2100)]).options[0];
  assert.equal(option.timing.aboardSeconds, 2100); assert.equal(option.timing.waitingSeconds, 960);
  assert.equal(option.seconds, 3060); assert.equal(option.timing.transfers, 0); assert.equal(option.complete, true);
});
test('Walking, initial wait, transfer wait and aboard sum to total without double counting changes', () => {
  const day = '2026-10-31';
  const option = normalize([leg('WALK', at(day, '08:08'), 120), leg('REGIONAL_RAIL', at(day, '08:10'), 1200),
    leg('WALK', at(day, '08:30'), 180), leg('REGIONAL_RAIL', at(day, '08:40'), 600)]).options[0];
  assert.equal(option.timing.walkingSeconds, 300); assert.equal(option.timing.initialWaitSeconds, 480);
  assert.equal(option.timing.transferWaitSeconds, 420); assert.equal(option.timing.aboardSeconds, 1800);
  assert.equal(option.timing.transfers, 1); assert.equal(option.seconds, 3000);
});
test('A through-service pause stays onboard and does not count as a transfer', () => {
  const day = '2026-10-31';
  const option = normalize([leg('REGIONAL_RAIL', at(day, '08:00'), 600),
    leg('REGIONAL_RAIL', at(day, '08:12'), 600, { interlineWithPreviousLeg: true })]).options[0];
  assert.equal(option.timing.transfers, 0); assert.equal(option.timing.waitingSeconds, 0);
  assert.equal(option.timing.aboardSeconds, 1320); assert.equal(option.seconds, 1320);
});
test('L1 fallback uses a full interval at the platform: 10 before 20:00, 14 from 20:00', () => {
  assert.equal(estimate(metro(), '2026-10-30', '19:59').waitSeconds, 600);
  assert.equal(estimate(metro(), '2026-10-30', '20:00').waitSeconds, 840);
  const option = normalize([leg('WALK', at('2026-10-30', '19:59'), 120), metro()], '2026-10-30', '19:59', 'metro').options[0];
  assert.equal(option.timing.status, 'estimated'); assert.equal(option.timing.waitingSeconds, 840);
  assert.equal(option.end, at('2026-10-30', '20:25')); assert.equal(option.seconds, 1560);
});
test('A scheduled L1 passage stays scheduled, not silently shifted by a full interval', () => {
  const raw = metro('L1', 'PISCINOLA', 'CENTRO DIREZIONALE', { scheduled: true, startTime: at('2026-10-30', '08:01'), endTime: at('2026-10-30', '08:11') });
  const option = normalize([raw], '2026-10-30', '08:00', 'metro').options[0];
  assert.equal(option.timing.waitingSeconds, 60); assert.equal(option.timing.status, 'scheduled');
});
test('L6 capolinea next departure is :10/:30/:50, intermediate stop receives a 20-minute estimate', () => {
  const terminal = estimate(metro('L6', 'MUNICIPIO', 'MOSTRA'), '2026-10-30', '08:11');
  assert.equal(terminal.departure, Date.parse(at('2026-10-30', '08:30'))); assert.equal(terminal.kind, 'official-terminal');
  const middle = estimate(metro('L6', 'CHIAIA', 'MOSTRA'), '2026-10-30', '08:11');
  assert.equal(middle.departure, Date.parse(at('2026-10-30', '08:31'))); assert.equal(middle.kind, 'frequency');
});
test('L6 weekday/weekend end, both directions, no extra late departures', () => {
  for (const [from, to] of [['MUNICIPIO', 'MOSTRA'], ['MOSTRA', 'MUNICIPIO']]) {
    const raw = metro('L6', from, to, { tripFrom: { name: from }, tripTo: { name: to } });
    assert.equal(estimate(raw, '2026-10-30', '21:10').available, true);
    assert.equal(estimate(raw, '2026-10-30', '21:11').available, false);
    assert.equal(estimate(raw, '2026-10-31', '14:50').available, true);
    assert.equal(estimate(raw, '2026-10-31', '14:51').available, false);
    assert.equal(estimate(raw, '2026-11-01', '14:51').available, false);
    assert.equal(estimate(raw, '2026-10-30', '07:09').departure, Date.parse(at('2026-10-30', '07:10')));
  }
});
test('L1 late service belongs to Friday/Saturday, not the device weekday after midnight', () => {
  assert.equal(estimate(metro(), '2026-10-31', '00:30').available, true);
  assert.equal(estimate(metro(), '2026-11-01', '00:30').available, true);
  assert.equal(estimate(metro(), '2026-11-02', '00:30').available, false);
  assert.equal(estimate(metro(), '2026-10-31', '01:10').available, false);
});
test('Dated October 26–29 notice overrides ordinary service and does not spill into October 30', () => {
  const raw = metro('L1', 'PISCINOLA', 'CENTRO DIREZIONALE', { scheduled: true, startTime: at('2026-10-29', '20:56'), endTime: at('2026-10-29', '21:06') });
  assert.equal(A.checkAnm(raw, Date.parse(raw.startTime)).blocked, true);
  raw.startTime = at('2026-10-30', '20:56'); raw.endTime = at('2026-10-30', '21:06');
  assert.equal(A.checkAnm(raw, Date.parse(raw.startTime)).blocked, false);
});
test('Intermediate stop after last terminal departure is valid when the trip left its terminal on time', () => {
  const raw = metro('L6', 'CHIAIA', 'MOSTRA', { realTime: false, scheduled: true,
    startTime: at('2026-10-30', '21:20'), endTime: at('2026-10-30', '21:25'), tripFrom: { name: 'MUNICIPIO', departure: at('2026-10-30', '21:10') } });
  assert.equal(A.checkAnm(raw, Date.parse(raw.startTime)).blocked, false);
});
test('A delayed last L6 train is checked against its scheduled terminal departure', () => {
  const raw = metro('L6', 'MUNICIPIO', 'MOSTRA', { scheduled: true, realTime: true,
    startTime: at('2026-10-30', '21:15'), endTime: at('2026-10-30', '21:25'), scheduledStartTime: at('2026-10-30', '21:10'),
    tripFrom: { name: 'MUNICIPIO', departure: at('2026-10-30', '21:15'), scheduledDeparture: at('2026-10-30', '21:10') } });
  assert.equal(A.checkAnm(raw, Date.parse(raw.startTime)).blocked, false);
});
test('Corridor warnings do not close whole Municipio or Museo stations', () => {
  const raw = metro('L1', 'MUNICIPIO', 'MUSEO', { scheduled: true, startTime: at('2026-10-30', '23:10'), endTime: at('2026-10-30', '23:20'),
    tripFrom: { name: 'PISCINOLA', departure: at('2026-10-30', '22:50') } });
  const check = A.checkAnm(raw, Date.parse(raw.startTime));
  assert.equal(check.blocked, false); assert.ok(check.notices.some(m => m.includes('PORTO'))); assert.ok(check.notices.some(m => m.includes('Museo')));
});
test('Explicit closed corridors are not offered as available street routes', () => {
  const raw = leg('WALK', at('2026-10-30', '22:10'), 300, { from: { name: 'Municipio' }, to: { name: 'Porto' }, steps: [{ streetName: 'Corridoio uscita PORTO' }] });
  assert.equal(normalize([raw], '2026-10-30', '22:10', 'walk').options[0].complete, false);
  delete raw.steps;
  assert.equal(normalize([raw], '2026-10-30', '22:10', 'walk').options[0].complete, true, 'A street route is not the closed corridor');
  raw.steps = [{ streetName: 'Corridoio uscita PORTO' }];
  assert.equal(normalize([raw], '2026-10-31', '21:58', 'walk').options[0].complete, false, 'Walking across the closure time is checked too');
});
test('Missing onboard duration, unknown direction and closing uncertainty stay incomplete', () => {
  assert.equal(estimate(metro('L1', 'PISCINOLA', 'CENTRO DIREZIONALE', { duration: null }), '2026-10-30', '08:00').available, false);
  assert.equal(estimate(metro('L1', 'GARIBALDI', 'MUSEO', { tripFrom: {}, tripTo: {} }), '2026-10-30', '08:00').available, false);
  const result = normalize([metro('L1', 'PISCINOLA', 'CENTRO DIREZIONALE', { duration: null })], '2026-10-30', '08:00', 'metro').options[0];
  assert.equal(result.complete, false); assert.equal(result.seconds, null);
});
test('Real-time label requires provider event evidence; inconsistent data does not masquerade as live', () => {
  const raw = leg('REGIONAL_RAIL', at('2026-10-31', '08:16'), 2100, { realTime: true });
  assert.equal(normalize([raw]).options[0].timing.status, 'scheduled');
  raw.from.departureTimestampReason = 'PREDICTED';
  assert.equal(normalize([raw]).options[0].timing.status, 'realtime');
  raw.to.arrivalTimestampReason = 'INCONSISTENT_RT';
  assert.notEqual(normalize([raw]).options[0].timing.status, 'realtime');
  assert.equal(normalize([raw]).options[0].complete, false);
});
test('Impossible transfer, cancelled train, no results, DST gap and summer/winter offsets', () => {
  const a = leg('REGIONAL_RAIL', at('2026-10-31', '08:00'), 1200), b = leg('REGIONAL_RAIL', at('2026-10-31', '08:19'), 600);
  assert.equal(normalize([a, b]).options[0].complete, false);
  assert.equal(normalize([{ ...a, cancelled: true }]).options[0].complete, false);
  assert.equal(normalize([]).options.length, 0);
  assert.throws(() => at('2026-03-29', '02:30'));
  assert.equal(at('2026-07-29', '08:00'), '2026-07-29T06:00:00.000Z');
  assert.equal(at('2026-10-31', '08:00'), '2026-10-31T07:00:00.000Z');
});
test('Formatting uses Italian date across midnight, keeps seconds and category; no invalid-date text', () => {
  const m = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/features/journeys/routeOptions.ts', 'utf8'), {
    compilerOptions: { module: 1, target: 9 },
  }).outputText, { module: m, exports: m.exports, Date, Intl });
  const F = m.exports;
  assert.equal(F.routeClock(at('2026-11-01', '00:15'), '2026-10-31'), '01/11 00:15');
  assert.equal(F.routeClock(null, '2026-10-31'), '—');
  assert.equal(F.routeDuration(90), '1 min 30 s'); assert.equal(F.routeDuration(null), 'Da verificare');
  assert.equal(F.placeLabel({ name: 'Napoli Centrale', category: 'Locale', subtitle: 'Napoli' }), 'Napoli Centrale · Locale · Napoli');
});
console.log(`PASS ${cases} journey timing/search scenarios. Offline fixtures only; no production writes.`);
