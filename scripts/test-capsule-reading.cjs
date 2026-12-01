const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');

const states = [];
let cursor = 0;
let active = true;
let effects = [];
const react = {
  createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  Fragment: 'Fragment',
  useEffect: effect => effects.push(effect),
  useState(initial) {
    const index = cursor++;
    if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial;
    return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
  },
  useRef(initial) {
    const index = cursor++;
    if (!(index in states)) states[index] = { current: initial };
    return states[index];
  },
};
const rows = [
  { id: 'first', author_id: 'partner', recipient_id: 'me', label: 'Prima', unlock_kind: 'date', unlock_at: '2026-12-01T12:00:00Z', status: 'open', read_at: '2026-12-01T12:00:00Z' },
  { id: 'second', author_id: 'partner', recipient_id: 'me', label: 'Seconda', unlock_kind: 'manual', status: 'open', read_at: '2026-12-01T12:00:00Z' },
  { id: 'sent', author_id: 'me', recipient_id: 'partner', label: 'Inviata', unlock_kind: 'manual', status: 'sealed', read_at: null },
];
const contents = Object.fromEntries(rows.map(row => [row.id, {
  capsule_id: row.id, body: 'Messaggio ' + row.id, photo_paths: [row.id + '/photo.jpg'], photo_settings: {},
}]));
const rpcCalls = [];
let confirm = true;
let temporaryFailure = false;
let temporaryRequests = 0;
const now = Date.parse('2026-11-26T12:00:00Z');
class TestDate extends Date { static now() { return now; } }
const togetherModule = { exports: {} };
const togetherJS = ts.transpileModule(fs.readFileSync('src/utils/together.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext('(function(require,module,exports){' + togetherJS + '\n})', {})(
  name => { throw new Error('Unexpected together import: ' + name); }, togetherModule, togetherModule.exports,
);
const primitives = Object.fromEntries(['Button', 'Card', 'Chip', 'Input', 'T'].map(name => [name, name]));
const mocks = {
  react,
  'react-native': { Switch: 'Switch', View: 'View' },
  'expo-image-picker': {},
  '../../config/supabase': { supabase: {
    from: () => ({ select: () => ({ eq: (_, id) => ({ single: async () => ({ data: contents[id], error: null }) }) }) }),
    functions: { invoke: async (_, { body }) => {
      temporaryRequests++;
      if (temporaryFailure) return { error: new Error('Offline'), data: null };
      const index = rows.findIndex(c => c.id === body.capsule_id);
      rows.splice(index, 1); // Realtime deletion may arrive before the reading response.
      return { data: { capsule_id: body.capsule_id, body: 'Una sola lettura', photo_paths: ['once/photo.jpg'], photo_urls: { 'once/photo.jpg': 'https://private.test/signed' } }, error: null };
    } },
  } },
  '../../services/photoPreparation': {},
  '../../components/MemoryPhotoFrame': { MemoryPhotoFrame: 'MemoryPhotoFrame' },
  '../../services/saveState': { trackResult: fn => fn() },
  '../../hooks/useActivity': { useScreenActive: () => active },
  '../../state/AppData': { useAppDataFields: () => ({ today: '2026-11-26', userId: 'me', visits: [] }) },
  '../../utils/confirm': { confirmAction: async () => confirm },
  '../../utils/together': togetherModule.exports,
  '../../ui/primitives': primitives,
  '../FeatureFrame': { FeatureFrame: 'FeatureFrame', useFeatureAction: () => ({ busy: false, run: async (action, after) => { await action(); await after?.(); } }) },
  '../useFeatureRows': { useFeatureRows: () => ({ rows, refresh: async () => {}, loading: false, error: null }), featureRpc: async (...args) => { rpcCalls.push(args); return args[0] === 'create_capsule_draft' ? 'draft-created' : undefined; } },
  '../../hooks/useProgressiveItems': { useProgressiveItems: items => ({ visible: items, hasMore: false }) },
  '../shared/MomentFields': { MomentFields: 'MomentFields' },
  '../../components/StoredPhoto': { StoredPhoto: 'StoredPhoto', StoredPhotoEditor: 'StoredPhotoEditor' },
  '../memories/photoLayout': {},
  '../../ui/Toast': { useToast: () => ({ error: message => { throw new Error(message); } }) },
};
const file = 'src/features/capsules/CapsulesScreen.tsx';
const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  fileName: file,
}).outputText;
const loaded = { exports: {} };
vm.runInNewContext('(function(require,module,exports){' + js + '\n})', { Date: TestDate })(
  name => { assert.ok(name in mocks, 'Unexpected import: ' + name); return mocks[name]; }, loaded, loaded.exports,
);
const render = () => { cursor = 0; effects = []; const tree = loaded.exports.CapsulesScreen(); effects.forEach(effect => effect()); return tree; };
const walk = node => Array.isArray(node) ? node.flatMap(walk) : node && typeof node === 'object' ? [node, ...walk(node.props?.children)] : [];
const button = (node, label) => { const found = walk(node).find(item => item.props.label === label); assert.ok(found, 'Missing control: ' + label); return found; };
const message = node => walk(node).some(item => item.props.children?.includes('💌 Il messaggio'));
const row = (screen, index) => screen.props.list.renderItem({ item: screen.props.list.items[index] });

(async () => {
  let screen = render();
  assert.equal(message(screen), false);
  await button(row(screen, 0), 'Rileggi').props.onPress();
  screen = render();
  assert.equal(message(screen), false, 'Reading must not appear in the list header');
  assert.equal(message(row(screen, 0)), true, 'Reading expands the selected capsule');
  assert.equal(message(row(screen, 1)), false, 'Other capsules stay collapsed');
  assert.ok(walk(row(screen, 0)).some(item => item.props.path === 'first/photo.jpg'), 'Photos remain inside the selected capsule');
  assert.equal(rpcCalls[0][1].p_id, 'first');
  await button(row(screen, 1), 'Rileggi').props.onPress();
  screen = render();
  assert.equal(message(row(screen, 0)), false);
  assert.equal(message(row(screen, 1)), true, 'Selecting another capsule moves the reader');
  button(row(screen, 1), 'Chiudi messaggio').props.onPress();
  screen = render();
  assert.equal(message(row(screen, 1)), false);
  await button(row(screen, 0), 'Rileggi').props.onPress();
  screen = render();
  button(screen, 'Le tue').props.onPress();
  screen = render();
  assert.equal(screen.props.list.items[0].id, 'sent');
  assert.equal(message(row(screen, 0)), false, 'Changing section clears the reader');
  await button(row(screen, 0), 'Leggi il contenuto').props.onPress();
  screen = render();
  assert.equal(message(row(screen, 0)), true, 'Author preview also expands inside its capsule');
  assert.equal(message(screen), false);
  await button(row(screen, 0), 'Modifica').props.onPress();
  screen = render();
  assert.equal(message(row(screen, 0)), false, 'Editing clears the inline preview');
  await button(screen, 'Chiudi').props.onPress();
  screen = render();
  await button(row(screen, 0), 'Leggi il contenuto').props.onPress();
  screen = render();
  button(screen, 'Crea una capsula').props.onPress();
  screen = render();
  assert.equal(message(row(screen, 0)), false, 'Creating a capsule clears the inline preview');
  console.log('PASS: capsule rereading and author preview expand inline, preserve photos, switch between capsules, close and reset on filter change.');

  async function prepareSchedule(day, time) {
    states.length = 0;
    screen = render();
    button(screen, 'Crea una capsula').props.onPress();
    screen = render();
    button(screen, 'Il tuo messaggio').props.onChangeText('Messaggio di prova');
    screen = render();
    walk(screen).find(item => item.type === 'Button' && item.props.label.startsWith('Scegli')).props.onPress();
    screen = render();
    walk(screen).find(item => item.type === 'MomentFields').props.onDay(day);
    screen = render();
    walk(screen).find(item => item.type === 'MomentFields').props.onTime(time);
    screen = render();
    button(screen, 'Rivedi').props.onPress();
    screen = render();
    rpcCalls.length = 0;
  }
  for (const time of ['13:01', '13:09']) {
    await prepareSchedule('2026-11-26', time);
    await button(screen, 'Sigilla capsula').props.onPress();
    assert.deepEqual(rpcCalls.map(call => call[0]), ['create_capsule_draft', 'seal_capsule_v4']);
    assert.equal(rpcCalls[1][1].p_id, 'draft-created');
    assert.equal(rpcCalls[1][1].p_unlock_at, '2026-11-26T12:' + time.slice(3) + ':00.000Z');
  }
  for (const time of ['13:00', '12:59']) {
    await prepareSchedule('2026-11-26', time);
    await assert.rejects(button(screen, 'Sigilla capsula').props.onPress(), /data e un orario futuri/);
    assert.equal(rpcCalls.length, 0, 'Reject elapsed times before creating a draft');
  }
  await prepareSchedule('2026-11-26', '25:61');
  await assert.rejects(button(screen, 'Sigilla capsula').props.onPress(), /Data non valida/);
  assert.equal(rpcCalls.length, 0);
  console.log('PASS: one- and nine-minute schedules reach the server; elapsed or invalid times are blocked before draft creation.');

  states.length = 0;
  rows.push({ id: 'once', author_id: 'partner', recipient_id: 'me', label: 'Una volta', unlock_kind: 'manual', status: 'sealed', is_ephemeral: true });
  screen = render();
  const index = screen.props.list.items.findIndex(c => c.id === 'once');
  confirm = false;
  await button(row(screen, index), 'Apri una volta').props.onPress();
  assert.equal(temporaryRequests, 0, 'Cancelling does not consume capsule');
  confirm = true; temporaryFailure = true;
  await assert.rejects(button(row(render(), index), 'Apri una volta').props.onPress(), /Apertura|apertura/);
  assert.ok(render().props.list.items.some(c => c.id === 'once'), 'Failed request retains unconsumed row');
  temporaryFailure = false;
  await button(row(render(), index), 'Apri una volta').props.onPress();
  screen = render();
  assert.equal(screen.props.list.items[index].id, 'once', 'Deleted capsule stays inline only while reading');
  const reading = row(screen, index);
  assert.ok(walk(reading).some(n => n.props.children?.includes('Una sola lettura')));
  assert.ok(walk(reading).some(n => n.type === 'MemoryPhotoFrame' && n.props.resolvedUri === 'https://private.test/signed'));
  assert.equal(walk(reading).some(n => ['Apri una volta', 'Rileggi'].includes(n.props.label)), false);
  button(reading, 'Chiudi messaggio').props.onPress();
  assert.equal(render().props.list.items.some(c => c.id === 'once'), false, 'Closing removes one-time reader permanently');
  rows.push({ id: 'background', author_id: 'partner', recipient_id: 'me', label: 'In primo piano', unlock_kind: 'manual', status: 'sealed', is_ephemeral: true });
  screen = render();
  const backgroundIndex = screen.props.list.items.findIndex(c => c.id === 'background');
  await button(row(screen, backgroundIndex), 'Apri una volta').props.onPress();
  assert.ok(render().props.list.items.some(c => c.id === 'background'));
  active = false; render(); active = true;
  assert.equal(render().props.list.items.some(c => c.id === 'background'), false, 'Leaving the screen/background closes the one-time reader');
  states.length = 0;
  screen = render(); button(screen, 'Crea una capsula').props.onPress();
  screen = render(); button(screen, 'Il tuo messaggio').props.onChangeText('Temporanea');
  screen = render(); walk(screen).find(n => n.type === 'Button' && n.props.label.startsWith('Scegli')).props.onPress();
  screen = render();
  const toggle = walk(screen).find(n => n.type === 'Switch' && n.props.accessibilityLabel === 'Capsula temporanea');
  assert.equal(toggle.props.value, false, 'Ordinary capsules remain default');
  toggle.props.onValueChange(true);
  button(render(), 'Un momento speciale').props.onPress();
  button(render(), 'Rivedi').props.onPress();
  await button(render(), 'Sigilla capsula').props.onPress();
  assert.equal(rpcCalls.at(-1)[1].p_ephemeral, true, 'Temporary option reaches atomic seal RPC');
  console.log('PASS temporary capsule UI: opt-in, confirmation/cancel, errors, realtime deletion, inline one-time reader, signed photos and no rereading after close.');
})().catch(error => { console.error(error); process.exitCode = 1; });

