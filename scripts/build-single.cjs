// Node port of build-single.py — rebuilds assistgo-single-file.html from frontend/
// (CSS, JS and logo images inlined). The existing single file is used as the page
// template, so run this after editing frontend/.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const fe = path.join(root, 'frontend');
const out = path.join(root, 'assistgo-single-file.html');
const page = fs.readFileSync(out, 'utf8');

function dataUri(name) {
  const bytes = fs.readFileSync(path.join(fe, 'assets', name));
  return 'data:image/webp;base64,' + bytes.toString('base64');
}

const css = fs.readFileSync(path.join(fe, 'css', 'styles.css'), 'utf8').replace(/\n+$/, '');
const order = ['config', 'core', 'views', 'actions', 'auth', 'plans-admin', 'team'];
let js = order
  .map(n => fs.readFileSync(path.join(fe, 'js', `${n}.js`), 'utf8').replace(/\n+$/, '') + '\n')
  .join('') + 'boot();\n';

const line = `const IMG_F='${dataUri('logo-full.webp')}',IMG_M='${dataUri('logo-mark.webp')}';`;
let n = 0;
js = js.replace(/^const IMG_F=.*$/gm, () => { n++; return line; });
if (n !== 1) throw new Error('could not find the IMG_F line in js/auth.js');

const c0 = page.indexOf('<style>\n') + 8;
const c1 = page.indexOf('</style>');
const j0 = page.lastIndexOf('<script>\n') + 9;
const j1 = page.indexOf('</script></body>');
if (c0 < 8 || c1 < 0 || j0 < 9 || j1 < 0) throw new Error('could not locate <style>/<script> markers in assistgo-single-file.html');

const result = page.slice(0, c0) + css + '\n' + page.slice(c1, j0) + js + page.slice(j1);
fs.writeFileSync(out, result, 'utf8');
console.log(`wrote ${path.basename(out)} (${Math.floor(Buffer.byteLength(result, 'utf8') / 1024)} KB)`);
