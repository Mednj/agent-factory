// Starting an agent with a stand-in for the claude command: its output must reach the factory without a crash.
'use strict';
const test = require('node:test'), fs = require('fs'), path = require('path'), os = require('os'), assert = require('node:assert'), runner = require('../../runner');
const T = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'af-run-'))), js = path.join(T, 'fake.js'), old = process.env.PATH;
fs.writeFileSync(js, "process.stdin.on('data', () => { }).on('end', () => { process.stdout.write('{\"type\":\"result\",\"subtype\":\"success\",\"is_er'); setTimeout(() => console.log('ror\":false,\"result\":\"All good.\"}'), 50); });");
if (process.platform === 'win32') fs.writeFileSync(path.join(T, 'claude.cmd'), `@"${process.execPath}" "${js}"\r\n`); else fs.writeFileSync(path.join(T, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${js}"\n`, { mode: 0o755 });
process.env.CLAUDE_CONFIG_DIR = path.join(T, 'claude'); // whatever happens, nothing of this test lands in your own Claude history
test.after(() => { process.env.PATH = old; fs.rmSync(T, { recursive: true, force: true, maxRetries: 5 }); });
test('an agent starts, its answer arrives in pieces, and the job ends well', async () => {
  process.env.PATH = T + path.delimiter + (process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32') : old); /* without the real claude.exe, which would win from the stand-in */ await new Promise(ok => runner.init({ home: path.join(T, 'home'), port: 1, onChange() { }, notice() { }, onLimit() { }, onInit() { } }, ok));
  const r = await new Promise(done => runner.run({ id: '11111111-1111-4111-8111-111111111111', cwd: T, text: 'Hello', mode: 'auto', done })); assert.equal(r.ok, true, r.why); assert.equal(r.text, 'All good.');
});
