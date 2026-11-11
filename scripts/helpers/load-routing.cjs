const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function loadRouting(file = 'supabase/functions/_shared/motis.js') {
  const m = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { module: m, exports: m.exports, URL, Date, Intl,
    require: name => loadRouting(path.resolve(path.dirname(file), name)),
  }, { filename: file });
  return m.exports;
}
module.exports = { loadRouting };
