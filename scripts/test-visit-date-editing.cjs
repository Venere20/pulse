const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const source = fs.readFileSync('src/screens/VisitDetailScreen.tsx', 'utf8');
const transpile = text => ts.transpileModule(text, { compilerOptions: { module: 1, target: 9, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
const dates = { exports: {} };
vm.runInNewContext(transpile(fs.readFileSync('src/utils/datePicker.ts', 'utf8')), { module: dates, exports: dates.exports });

async function check(platform) {
  const state = [], calls = [], reminders = [], messages = [], refreshes = [];
  let cursor = 0, failure = null;
  const visit = { id: 'existing', title: 'Weekend', start_date: '2026-12-10', end_date: '2026-12-12',
    status: 'planned', memory_photos: ['photo'], started_at: null, ended_at: null };
  const react = { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useEffect: () => {}, useMemo: fn => fn(),
    useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], value => state[i] = typeof value === 'function' ? value(state[i]) : value]; },
    useRef(initial) { const i = cursor++; if (!(i in state)) state[i] = { current: initial }; return state[i]; } };
  const mocks = {};
  for (const match of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)) {
    mocks[match[2]] = Object.fromEntries(match[1].split(',').map(name => [name.trim(), name.trim()]));
  }
  Object.assign(mocks, {
    react,
    'react-native': { View: 'View', Image: 'Image', Modal: 'Modal', TouchableOpacity: 'TouchableOpacity', Platform: { OS: platform } },
    '../theme/ThemeProvider': { useTheme: () => ({ c: {}, s: {} }) },
    '../ui/Toast': { useToast: () => ({ error: m => messages.push(m), success: m => messages.push(m) }) },
    '../hooks/useActivity': { useScreenActive: () => true },
    '../hooks/useVisitClock': { useVisitClock: () => Date.now() },
    '../utils/together': { togetherState: () => ({}) },
    '../utils/dates': { daysBetween: () => 10, formatDateIt: s => s },
    '../utils/datePicker': dates.exports,
    '../features/journeys/model': { TRAVEL_MODES: [] },
    '../services/saveState': { trackResult: fn => fn() },
    '../services/notification': { scheduleVisitReminder: async v => reminders.push(v) },
    '../state/AppData': { isConcluded: () => visit.status === 'concluded', useAppDataFields: () => ({ visits: [visit], bucket: [], visitBucket: [],
      expenses: [], settlements: [], today: '2026-12-01', loaded: true, refresh: async tables => refreshes.push(tables) }) },
    '../config/supabase': { supabase: { from(table) { assert.equal(table, 'visits'); return { update(payload) {
      calls.push(payload); return { eq(key, id) { assert.equal(key, 'id'); assert.equal(id, visit.id);
        return { select: () => ({ single: async () => ({ data: failure ? null : { id }, error: failure }) }) }; } }; } }; } } },
  });
  const module = { exports: {} };
  vm.runInNewContext(transpile(source), { module, exports: module.exports, require: name => mocks[name] || {}, console });
  const render = () => { cursor = 0; return module.exports.VisitDetailScreen({ visitId: visit.id, onBack() {} }); };
  const walk = n => Array.isArray(n) ? n.flatMap(walk) : n && typeof n === 'object' && n.props ? [n, ...Object.values(n.props).flatMap(walk)] : [];
  const get = (type, label) => { const node = walk(render()).find(n => n.type === type && n.props.label === label); assert.ok(node, label); return node.props; };
  const sheet = () => walk(render()).find(n => n.type === 'BottomSheet' && n.props.title === 'Modifica incontro').props;
  const open = () => get('IconButton', 'Modifica incontro').onPress();
  const save = () => get('Button', 'Salva modifiche').onPress();
  open();
  assert.equal(get('DateField', 'Data di inizio').value, visit.start_date);
  assert.equal(get('DateField', 'Data di fine').value, visit.end_date);
  get('DateField', 'Data di inizio').onChange('2027-01-03');
  assert.equal(get('DateField', 'Data di fine').value, '2027-01-03', 'Moving start beyond end makes a valid single-day meeting');
  get('DateField', 'Data di fine').onChange('2027-01-05');
  const press = get('Button', 'Salva modifiche').onPress;
  await Promise.all([press(), press()]);
  assert.equal(calls.length, 1, 'Double tap saves once');
  assert.equal(calls[0].start_date, '2027-01-03'); assert.equal(calls[0].end_date, '2027-01-05');
  assert.equal(calls[0].reminder_sent_at, null);
  for (const field of ['id', 'started_at', 'ended_at', 'status', 'memory_photos']) assert.equal(field in calls[0], false, field + ' preserved');
  assert.equal(reminders[0].start_date, '2027-01-03'); assert.equal(refreshes.length, 1); assert.equal(sheet().visible, false);
  open();
  get('DateField', 'Data di fine').onChange('2026-12-09'); await save(); assert.equal(calls.length, 1);
  get('DateField', 'Data di fine').onChange('2026-02-30'); await save(); assert.equal(calls.length, 1);
  open(); get('DateField', 'Data di inizio').onChange('2027-02-01');
  sheet().onClose(); open(); assert.equal(get('DateField', 'Data di inizio').value, visit.start_date, 'Cancel discards draft');
  failure = { message: 'Accesso negato' }; await save(); assert.equal(sheet().visible, true); assert.ok(messages.some(m => m.includes(failure.message)));
  failure = null; await save(); assert.equal(sheet().visible, false);
  assert.equal('start_date' in calls.at(-1), false, 'Other edits preserve stored date timestamps');
  assert.equal('reminder_sent_at' in calls.at(-1), false);
  visit.status = 'concluded'; visit.started_at = '2026-11-10T18:00:00Z'; visit.ended_at = '2026-11-11T18:00:00Z';
  open(); get('DateField', 'Data di inizio').onChange('2026-11-10'); get('DateField', 'Data di fine').onChange('2026-11-11'); await save();
  assert.equal(calls.at(-1).start_date, '2026-11-10'); assert.equal('started_at' in calls.at(-1), false);
  console.log(`PASS ${platform}: edit existing meeting dates, cross-month/year, single day, validation, cancel, retry, duplicate tap, reminders and preserved actual times/links.`);
}
(async () => { await check('web'); await check('android'); })().catch(error => { console.error(error); process.exitCode = 1; });
