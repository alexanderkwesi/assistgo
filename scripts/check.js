// Syntax-checks every frontend script so a typo is caught before it reaches a browser.
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..', 'frontend', 'js');
let bad = 0;
for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.js'))) {
  try { new vm.Script(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f }); console.log('ok  ', f); }
  catch (e) { bad++; console.error('FAIL', f, '-', e.message); }
}
process.exit(bad ? 1 : 0);
