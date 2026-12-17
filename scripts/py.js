// Runs Python with the backend venv if it exists (Windows or Linux/macOS), else system Python.
// Loads backend/.env into the environment. Run from the project root (npm does this).
// Use --system as the first argument to skip the venv.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = process.cwd();
let args = process.argv.slice(2);
const useSystem = args[0] === '--system';
if (useSystem) args = args.slice(1);

const env = { ...process.env };
const envFile = path.join(root, 'backend', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const venv = path.join(root, 'backend', '.venv');
const venvPython = [path.join(venv, 'Scripts', 'python.exe'), path.join(venv, 'bin', 'python')].find(fs.existsSync);
const candidates = (!useSystem && venvPython ? [venvPython] : []).concat(['python3', 'python', 'py']);

for (const py of candidates) {
  const r = spawnSync(py, args, { stdio: 'inherit', env });
  if (r.error && r.error.code === 'ENOENT') continue;
  process.exit(r.status === null ? 1 : r.status);
}
console.error('Python was not found. Install Python 3 and try again.');
process.exit(1);