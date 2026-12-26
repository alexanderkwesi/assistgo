// Syntax-checks the Python backend if a Python interpreter is available on this host.
// Skips (without failing the build) when Python is not installed, since the backend
// is validated at runtime by whatever runs it.
const { execFileSync } = require('child_process');

const candidates = process.platform === 'win32'
  ? ['python', 'python3', 'py']
  : ['python3', 'python'];

let bin = null;
for (const c of candidates) {
  try {
    execFileSync(c, ['--version'], { stdio: 'ignore' });
    bin = c;
    break;
  } catch {}
}

if (!bin) {
  console.log('skip py_compile (no Python interpreter found on this host)');
  process.exit(0);
}

try {
  execFileSync(bin, ['-m', 'py_compile', 'backend/assistgo_api.py'], { stdio: 'inherit' });
  console.log('ok   backend/assistgo_api.py');
} catch (e) {
  console.error('FAIL backend/assistgo_api.py');
  process.exit(1);
}
