// Syntax-checks every frontend script so a typo is caught before it reaches a browser.
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..', 'frontend', 'js');
let bad = 0;
for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  // Frontend ES modules (import/export) cannot be parsed as CommonJS by vm.Script;
  // the bundler/build step validates those, so skip them here.
  if (/^\s*(?:import|export)\b/m.test(src)) { console.log('skip', f, '(ES module)'); continue; }
  try { new vm.Script(src, { filename: f }); console.log('ok  ', f); }
  catch (e) { bad++; console.error('FAIL', f, '-', e.message); }
}
process.exit(bad ? 1 : 0);
