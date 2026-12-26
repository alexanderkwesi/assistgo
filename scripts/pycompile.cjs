const { execFileSync } = require('child_process');
const bin = process.platform === 'win32' ? 'python' : 'python3';
execFileSync(bin, ['-m', 'py_compile', 'backend/assistgo_api.py'], { stdio: 'inherit' });
