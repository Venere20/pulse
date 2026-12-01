const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const manifest = require('../package.json');
const lock = require('../package-lock.json');
const missing = [];
for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })) {
  const installed = path.join(root, 'node_modules', name, 'package.json');
  const expected = lock.packages['node_modules/' + name]?.version;
  try {
    const actual = JSON.parse(fs.readFileSync(installed, 'utf8')).version;
    if (!expected || actual !== expected) missing.push(`${name}: ${actual} (attesa ${expected})`);
  } catch { missing.push(`${name}: non installato localmente`); }
}
if (missing.length) {
  console.error('Dipendenze mancanti o diverse dal lockfile:\n' + missing.map(name => '  - ' + name).join('\n'));
  console.error('\nEsegui npm ci dalla cartella Pulse, poi npm run verify.');
  process.exit(1);
}
if (!process.env.npm_execpath || !fs.existsSync(process.env.npm_execpath)) {
  console.error('Avvia la verifica con npm run verify.');
  process.exit(1);
}
for (const task of ['typecheck', 'lint', 'test:visit-dates', 'test:capsules', 'test:monthly-settlements', 'test:features', 'build:web']) {
  console.log(`\n--- ${task} ---`);
  const result = spawnSync(process.execPath, [process.env.npm_execpath, 'run', task], {
    cwd: root, stdio: 'inherit', env: { ...process.env, CI: '1' },
  });
  if (result.error || result.status !== 0) {
    console.error(`Verifica interrotta: ${task}.`, result.error?.message ?? '');
    process.exit(result.status || 1);
  }
}
console.log('\nPASS: TypeScript, lint, test capsule, riepilogo/rimborsi, funzionalità e build web.');
