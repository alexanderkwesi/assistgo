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

// Locate the <style>...</style> block (first occurrence) and the last <script>...</script>
// block before </body>, tolerating attributes and any whitespace/newlines.
const styleOpen = /<style\b[^>]*>\r?\n?/i.exec(page);
const styleClose = page.indexOf('</style>', styleOpen ? styleOpen.index : 0);
const bodyClose = page.lastIndexOf('</body>');
const scriptOpen = bodyClose >= 0
  ? page.slice(0, bodyClose).lastIndexOf('<script')
  : page.lastIndexOf('<script');
const scriptTagEnd = scriptOpen >= 0 ? page.indexOf('>', scriptOpen) + 1 : -1;
const scriptClose = page.indexOf('</script>', scriptTagEnd);

const missing = [];
if (!styleOpen) missing.push('<style>');
if (styleClose < 0) missing.push('</style>');
if (scriptOpen < 0) missing.push('<script>');
if (scriptClose < 0) missing.push('</script>');
if (missing.length) {
  throw new Error(
    `could not locate markers in assistgo-single-file.html: ${missing.join(', ')} ` +
    `(found <style>=${!!styleOpen}, </style>=${styleClose >= 0}, <script>=${scriptOpen >= 0}, </script>=${scriptClose >= 0})`
  );
}

// Replace style content and script content in place, matching the Python slicing:
//   page[:c0] + css + "\n" + page[c1:j0] + js + page[j1:]
const c0 = styleOpen.index + styleOpen[0].length; // just after "<style ...>\n"
const c1 = styleClose;                            // at "</style>"
const j0 = scriptTagEnd;                          // just after "<script ...>"
const j1 = scriptClose;                           // at "</script>"
const result = page.slice(0, c0) + css + '\n' + page.slice(c1, j0) + js + page.slice(j1);

fs.writeFileSync(out, result, 'utf8');
console.log(`wrote ${path.basename(out)} (${Math.floor(Buffer.byteLength(result, 'utf8') / 1024)} KB)`);

// Angel deploys the built frontend from dist/ with index.html as the entry point.
// Write the same single-file bundle there and copy any loose static files the site needs.
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'index.html'), result, 'utf8');
for (const f of fs.readdirSync(fe)) {
  if (f === 'index.html') continue;   // never overwrite the single-file bundle
  const src = path.join(fe, f);
  if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(dist, f));
}
console.log('wrote dist/index.html');
