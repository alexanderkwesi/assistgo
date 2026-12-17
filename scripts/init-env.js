// Creates backend/.env with a random secret on first setup. Never overwrites an existing file.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const file = path.join(process.cwd(), 'backend', '.env');
if (fs.existsSync(file)) { console.log('backend/.env already exists, left unchanged.'); process.exit(0); }
const admin = 'AG-' + crypto.randomBytes(9).toString('base64url');
fs.writeFileSync(file, [
  '# Local development settings. Do not commit this file.',
  'AG_SECRET=' + crypto.randomBytes(48).toString('base64url'),
  'AG_ORIGINS=http://localhost:5500,http://127.0.0.1:5500',
  'AG_ADMIN_CODE=' + admin,
  'AG_API_URL=http://localhost:8900',
  'AG_FRONTEND=http://localhost:5500',
  'AG_GBP_NGN=1800',
  '# FLW_SECRET_KEY=',
  '# FLW_SECRET_HASH=',
  ''
].join('\n'));
console.log('Created backend/.env');
console.log('Admin invite code for the Admin sign-up page: ' + admin);