// `npm test`: the unit and integration tests (test/unit, node:test), then the end-to-end smoke test (test/smoke.js),
// which starts the real server in demo mode. `npm run test:unit` and `npm run test:e2e` run one half.
// Files are passed one by one, because Node 18 and Node 22 read a folder argument to --test differently.
'use strict';
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const which = process.argv[2] || 'all', unit = path.join(__dirname, 'unit');
let code = 0;
if (which !== 'e2e') {
  const files = fs.readdirSync(unit).filter(f => f.endsWith('.test.js')).map(f => path.join(unit, f));
  code ||= spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' }).status ?? 1;
}
if (which !== 'unit') code = (spawnSync(process.execPath, [path.join(__dirname, 'smoke.js')], { stdio: 'inherit' }).status ?? 1) || code;
process.exit(code);
