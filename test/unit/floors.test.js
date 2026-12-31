// Which folders get a floor: your projects do, throwaway folders that tests run Claude in don't.
'use strict';
const test = require('node:test'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), assert = require('node:assert'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), T = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'af-floors-'))); test.after(() => fs.rmSync(T, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const floorsOf = async home => {
  const tmp = path.join(T, 'tmp'), cfg = path.join(T, 'claude'), port = await new Promise(ok => { const s = require('net').createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--port', String(port), '--dir', cfg], { stdio: 'ignore', env: { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp, AGENT_FACTORY_HOME: home, FACTORY_KEY: 'k'.repeat(48) } });
  const closed = new Promise(r => child.on('close', r));
  const first = () => new Promise((ok, no) => { const q = http.get({ host: '127.0.0.1', port, path: '/events' }, r => { let s = ''; r.on('data', d => { s += d; if (s.includes('\n\n')) { q.destroy(); ok(JSON.parse(s.slice(6, s.indexOf('\n\n')))); } }); }); q.on('error', no); });
  try { for (let i = 0; ; i++) try { return (await first()).projects.map(p => p.name).sort(); } catch (e) { if (i > 60) throw e; await new Promise(r => setTimeout(r, 250)); } } finally { child.kill(); await closed; }
};
test('test runs in the temporary folder get no floor, your projects and folders you added do', { timeout: 60e3 }, async () => {
  const dirs = { shop: path.join(T, 'shop'), added: path.join(T, 'tmp', 'added'), 'af-run-x': path.join(T, 'tmp', 'af-run-x'), gone: path.join(T, 'tmp', 'gone', 'p') }; for (const [n, d] of Object.entries(dirs)) if (n !== 'gone') fs.mkdirSync(d, { recursive: true });
  for (const [n, d] of Object.entries(dirs)) { const s = path.join(T, 'claude', 'projects', n); fs.mkdirSync(s, { recursive: true }); fs.writeFileSync(path.join(s, 'a.jsonl'), JSON.stringify({ type: 'user', cwd: d, timestamp: new Date().toISOString(), message: { role: 'user', content: 'Hello' } }) + '\n'); }
  const home = path.join(T, 'home'); fs.mkdirSync(home); fs.writeFileSync(path.join(home, 'folders.json'), JSON.stringify([{ path: dirs.added, at: Date.now() }]));
  assert.deepEqual(await floorsOf(home), ['added', 'shop']); assert.deepEqual(await floorsOf(path.join(T, 'tmp', 'home')), ['added', 'af-run-x', 'p', 'shop'], 'a factory that is a test itself sees them');
});
