// Real exported app, synthetic account and HTTP responses; external network blocked.
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), assert = require('node:assert/strict');
const { chromium, webkit } = require('C:/Users/39345/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const A = '00000000-0000-4000-8000-000000000001', B = '00000000-0000-4000-8000-000000000002', V = '00000000-0000-4000-8000-000000000010';
async function serve() {
  const file = path.resolve('scripts/serve-local-demo.cjs'), m = new Module(file, module); m.filename = file; m.paths = module.paths;
  m._compile(fs.readFileSync(file, 'utf8').replace("path.resolve(__dirname, '../.feature-build/design-system-2-web')", JSON.stringify(path.resolve(process.env.PULSE_TEST_WEB_ROOT||'.feature-build/timeline-v32-web'))), file);
  await new Promise(r => m.exports.listen(0, '127.0.0.1', r)); return m.exports;
}
(async () => {
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  try {
    for (const [engine, width] of [['chromium', 320], ['webkit', 390], ['chromium', 1280]]) {
      const browser = await (engine === 'webkit' ? webkit : chromium).launch({ headless: true, ...(engine === 'chromium' ? { executablePath: 'C:/Users/39345/AppData/Local/ms-playwright/chromium-1194/chrome-win/chrome.exe' } : {}) });
      let debugPage;
      try {
        const c = await browser.newContext({ viewport: { width, height: 960 }, isMobile: width < 500, hasTouch: width < 500 });
        await c.route('**/*', r => r.request().url().startsWith(base + '/') ? r.continue() : r.abort());
        await c.routeWebSocket('**/*', ws => ws.close());
        await c.addInitScript(({ A, B, V }) => {
          localStorage.setItem('pulse-local-demo-login-v1', 'yes');
          localStorage.setItem('pulse-draft:release-notes:' + A, '2026-10-31-lavagna-diario-aliscafo');
          document.addEventListener('DOMContentLoaded', () => {
            const original = window.fetch;
            window.__plans = []; window.__saved = [];
            window.__inputEvents = [];
            for (const type of ['input', 'change', 'keydown', 'blur']) document.addEventListener(type, event => {
              if (event.target.getAttribute?.('aria-label') === 'Partenza · ora italiana (HH:MM)') window.__inputEvents.push({ type, value: event.target.value, key: event.key, readOnly: event.target.readOnly });
            }, true);
            const visit = { id: V, title: 'Ricerca stazioni di prova', start_date: '2026-10-29', end_date: '2026-10-29', location: 'Roma', meeting_point: 'Napoli Centrale', status: 'concluded', created_by: A,
              journey_plan: { version: 1, counting: 'shared-once', legs: [{ id: 'other', from: 'Casa', to: 'Centrale', mode: 'Treno', participants: [B], direction: 'out', distance_m: 40000, source: 'manual' }] } };
            const restored=localStorage.getItem('journey-diary-test');if(restored)Object.assign(visit,JSON.parse(restored));
            const central = { name: 'NAPOLI CENTRALE', kind: 'STOP', providerId: 'it-trenitalia_09218:station', category: 'Stazione ferroviaria', subtitle: 'Napoli', lat: 40.852232, lon: 14.27291 };
            const origin = { name: 'S.MARCELLINO FRIGNANO', kind: 'STOP', providerId: 'it-trenitalia_09005', category: 'Stazione ferroviaria', subtitle: 'San Marcellino', lat: 40.991456, lon: 14.171978 };
            const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
            window.fetch = async (input, options = {}) => {
              const u = new URL(typeof input === 'string' ? input : input.url, location.href), body = JSON.parse(options.body || '{}');
              if (u.pathname === '/rest/v1/visits') return json(new Headers(options.headers).get('Accept')?.includes('vnd.pgrst.object') ? visit : [visit]);
              if (u.pathname === '/functions/v1/journey-plan') {
                window.__plans.push(body);
                if (body.action === 'lookup') return json({ places: body.text.startsWith('San') ? [origin] : [central, { name: 'Napoli Centrale', kind: 'PLACE', providerId: 'node/4128548532', category: 'Locale', subtitle: 'Napoli · Municipalità 5', lat: 40.8445663, lon: 14.2251162 }] });
                if (body.mode === 'walk') return json({ options: [], notice: 'Nessuna corsa disponibile per la data e l’ora richieste.' });
                const metro = body.mode === 'metro';
                const items = metro ? [[14, 10, 'L1']] : [[16, 35, 'REG 21431'], [38, 33, 'REG 21045']];
                return json({ options: items.map(([wait, ride, line]) => {
                  const start = body.day + 'T' + body.hour + ':00+01:00', departure = new Date(Date.parse(start) + wait * 60000).toISOString(), end = new Date(Date.parse(departure) + ride * 60000).toISOString();
                  return { meters: metro ? 2400 : 34000, start, end, seconds: (wait + ride) * 60, complete: true, uncertain: false, checkedAt: '2026-10-31T07:00:00Z',
                    timing: { complete: true, status: metro ? 'estimated' : 'scheduled', walkingSeconds: 0, waitingSeconds: wait * 60, initialWaitSeconds: wait * 60, transferWaitSeconds: 0, aboardSeconds: ride * 60, totalSeconds: (wait + ride) * 60, transfers: 0,
                      messages: metro ? ['Corridoio PORTO a Municipio chiuso dalle 22:00: verificare un accesso esterno.'] : [],
                      references: metro ? [{ source: 'https://www.anm.it/s/linea-anm/a0YR200000TerNTMAZ/l1?language=it', verifiedAt: '2026-10-30' }] : [] },
                    legs: [{ mode: metro ? 'SUBWAY' : 'REGIONAL_RAIL', label: metro ? 'Metro' : 'Treno regionale', line, from: metro ? 'Garibaldi' : origin.name, to: metro ? 'Municipio' : central.name,
                      start: departure, end, seconds: ride * 60, timingSource: metro ? 'frequency' : 'scheduled', ...(metro ? { frequencyMinutes: 14 } : {}) }] };
                }) });
              }
              if (u.pathname === '/rest/v1/rpc/save_visit_journey_diary') { window.__saved.push(body);const record={...body.p_record,saved_at:new Date().toISOString()};visit.journey_diary=[record];localStorage.setItem('journey-diary-test',JSON.stringify(visit));return json(record); }
              return original(input, options);
            };
          });
        }, { A, B, V });
        const p = await c.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(15000);
        debugPage = p;
        const button = name => p.getByRole('button', { name, exact: true });
        await p.goto(base + '/visit/' + V); await p.getByRole('tab', { name: 'Viaggio', exact: true }).click();
        await button('Pianifica percorsi e tappe').click(); await button('Modifica percorso').click(); await button('Stazioni ferroviarie').click();
        const search = p.getByLabel('Luogo, stazione o locale', { exact: true });
        await search.fill('San Marcellino'); await button('Cerca luogo').click(); await button('S.MARCELLINO FRIGNANO · Stazione ferroviaria · San Marcellino').click();
        await button('Azioni tappa 1').click(); await button('Rimuovi').click();
        await search.fill('Napoli Centrale'); await button('Cerca luogo').click();
        await button('Napoli Centrale · Locale · Napoli · Municipalità 5').waitFor();
        assert.equal(await p.evaluate(() => window.__plans.filter(r => r.preset === 'shared').length), 0, 'Lookup does not select or calculate automatically');
        await button('NAPOLI CENTRALE · Stazione ferroviaria · Napoli').click();
        await p.getByLabel('Partenza · ora italiana (HH:MM)', { exact: true }).fill('08:00');
        await button('Calcola').click(); await p.getByText('Totale dall’ora scelta: 51 min', { exact: true }).waitFor();
        assert.equal(await p.getByText('Cammino: 0 min · A bordo: 35 min', { exact: true }).count(), 1);
        const request = await p.evaluate(() => window.__plans.find(r => r.preset === 'shared'));
        assert.equal(request.mode, 'train'); assert.equal(request.from.providerId, 'it-trenitalia_09005'); assert.equal(request.to.providerId, 'it-trenitalia_09218:station');
        await p.getByRole('radio', { name: /Opzione 2: 34 km.*71 min/ }).click();
        await p.getByText('Cammino: 0 min · A bordo: 33 min', { exact: true }).waitFor();
        await button('Conferma e salva').click(); await button('Conferma').click();
        await p.waitForFunction(() => window.__saved.length === 1);
        await p.getByText('Timeline conservata nel ricordo della giornata. Chilometri e statistiche aggiornati.', { exact: true }).waitFor();
        // React Native Web keeps the modal focus trap until its exit animation ends.
        await button('Conferma').waitFor({ state: 'detached' });
        assert.equal((await p.evaluate(() => window.__saved[0])).p_legs[0].distance_m, 34000);
        await p.reload();await p.getByRole('tab',{name:'Viaggio',exact:true}).click();await button('Pianifica percorsi e tappe').click();
        await p.getByText('Itinerario confermato e conservato',{exact:true}).waitFor();
        assert.equal(await p.evaluate(()=>window.__plans.length),0,'Reopening a diary does not call lookup or routing');
        await p.getByText('Cammino: 0 min · A bordo: 33 min',{exact:true}).waitFor();
        await button('Modifica percorso').click();assert.equal(await p.getByLabel('Partenza · ora italiana (HH:MM)',{exact:true}).inputValue(),'08:00');
        // Planner controls precede the separate personal transport preferences.
        await button('Metro').first().click();
        const hourField = p.getByLabel('Partenza · ora italiana (HH:MM)', { exact: true });
        await hourField.fill(''); await hourField.pressSequentially('20:00', { delay: 30 }); await hourField.press('Tab');
        assert.equal(await hourField.inputValue(), '20:00');
        await button('Calcola').click(); await p.getByText('Stima basata sulla frequenza · intervallo 14 min', { exact: true }).waitFor();
        await button('Consulta il riferimento ufficiale ANM').waitFor();
        await p.getByText('Totale dall’ora scelta: 24 min', { exact: true }).waitFor();
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
        await p.screenshot({ path: `.feature-build/timeline-v32/ui-${engine}-${width}.png`, fullPage: true });
        await button('Cammino').first().click(); await button('Calcola').click();
        await p.getByText('Nessuna corsa disponibile per la data e l’ora richieste.', { exact: true }).first().waitFor();
        assert.equal(await button('Conferma e salva').isEnabled(), false);
        assert.deepEqual(errors, []);
        console.log(`PASS ${engine} ${width}px: explicit station/homonym choice; stop IDs; train and metro selection; times breakdown/alternatives; confirmation; ANM reference/estimate; missing route; no horizontal overflow or JS errors.`);
      } catch (error) {
        if (debugPage) {
          fs.writeFileSync(`.feature-build/timeline-v32/ui-failure-${engine}-${width}.json`, JSON.stringify(await debugPage.evaluate(() => ({ text: document.body.innerText, events: window.__inputEvents, inputs: [...document.querySelectorAll('input')].map(i => ({ label: i.getAttribute('aria-label'), value: i.value, readOnly: i.readOnly })), plans: window.__plans, saved: window.__saved })), null, 2));
          await debugPage.screenshot({ path: `.feature-build/timeline-v32/ui-failure-${engine}-${width}.png`, fullPage: true });
        }
        throw error;
      } finally { await browser.close(); }
    }
  } finally { await new Promise(r => server.close(r)); }
})().catch(e => { console.error(e); process.exitCode = 1; });
