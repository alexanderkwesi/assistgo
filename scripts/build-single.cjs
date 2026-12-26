// scripts/build-single.cjs — Node port of build-single.py
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const frontend = path.join(root, 'frontend');

// Read index.html, inline referenced CSS and JS, write a single output file.
let html = fs.readFileSync(path.join(frontend, 'index.html'), 'utf8');

// Inline stylesheets: <link rel="stylesheet" href="...">
html = html.replace(/<link[^>]+rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi, (m, href) => {
  const css = fs.readFileSync(path.join(frontend, href.replace(/^\//, '')), 'utf8');
  return `<style>\n${css}\n</style>`;
});

// Inline scripts: <script src="..."></script>
html = html.replace(/<script[^>]*src=["']([^"']+)["'][^>]*><\/script>/gi, (m, src) => {
  const js = fs.readFileSync(path.join(frontend, src.replace(/^\//, '')), 'utf8');
  return `<script>\n${js}\n</script>`;
});

// Write the single-file output (match build-single.py's output path/name exactly).
const outPath = path.join(frontend, 'index.single.html');
fs.writeFileSync(outPath, html);
console.log('Built', path.relative(root, outPath));
