// Checks that the factory still starts and serves the game. Runs in CI on every push, and locally with `npm test`.
// It never touches your real Claude folders: it uses the demo, which writes fake sessions to a temp folder.
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), net = require('net'), zlib = require('zlib');
const { spawn, execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
let failed = 0;
const ok = (good, what) => { console.log(`${good ? 'ok  ' : 'FAIL'} ${what}`); if (!good) failed++; };

// 1. Every script parses.
const scripts = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', '.git'].includes(e.name)) continue;
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f); else if (e.name.endsWith('.js')) scripts.push(f);
  }
})(ROOT);
for (const f of scripts) {
  let good = true; try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { good = false; console.error(String(e.stderr)); }
  ok(good, 'syntax ' + path.relative(ROOT, f));
}

// 2. The manifests are valid JSON.
for (const f of ['package.json', 'extension/manifest.json']) {
  let good = true; try { JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { good = false; }
  ok(good, 'json ' + f);
}

// 3. agent-factory.mcpb holds the same files as extension/ (it is a zip of that folder).
function unzip(buf) {
  const files = {}; let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip');
  let p = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n--;) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), note = buf.readUInt16LE(p + 32), at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen); p += 46 + nameLen + extra + note;
    if (name.endsWith('/')) continue;
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), data = buf.subarray(start, start + size);
    files[name] = method === 8 ? zlib.inflateRawSync(data) : data;
  }
  return files;
}
try {
  const packed = unzip(fs.readFileSync(path.join(ROOT, 'agent-factory.mcpb'))), ext = path.join(ROOT, 'extension'), local = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else local.push(path.relative(ext, f).split(path.sep).join('/')); } })(ext);
  const norm = b => b.toString('latin1').replace(/\r\n/g, '\n'); // git may change line endings on checkout
  const stale = local.filter(n => !packed[n] || norm(packed[n]) !== norm(fs.readFileSync(path.join(ext, n)))).concat(Object.keys(packed).filter(n => !local.includes(n)));
  ok(!stale.length, 'agent-factory.mcpb matches extension/' + (stale.length ? ` (differs: ${stale.join(', ')}). Zip extension/ again into agent-factory.mcpb` : ''));
} catch (e) { ok(false, 'agent-factory.mcpb can be read: ' + e.message); }

// 4. The demo starts and serves the page, its files, and live state.
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const get = (port, p, firstChunk) => new Promise((resolve, reject) => {
  const req = http.get({ host: '127.0.0.1', port, path: p, headers: { host: `localhost:${port}` } }, res => {
    let body = '';
    res.on('data', c => { body += c; if (firstChunk && body.includes('\n\n')) { req.destroy(); resolve({ status: res.statusCode, body }); } });
    res.on('end', () => resolve({ status: res.statusCode, body }));
  });
  req.on('error', e => firstChunk && e.code === 'ECONNRESET' ? null : reject(e));
  req.setTimeout(15e3, () => { req.destroy(); reject(new Error('timed out')); });
});
(async () => {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--demo', '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  try {
    const t0 = Date.now(); while (!log.includes('Agent Factory is open')) { if (Date.now() - t0 > 20e3 || child.exitCode != null) throw new Error('the server did not start'); await new Promise(r => setTimeout(r, 200)); }
    ok(true, 'demo server starts');
    const page = await get(port, '/'); ok(page.status === 200 && page.body.includes('<canvas id="game"'), 'GET / serves the game');
    for (const asset of [...page.body.matchAll(/(?:src|href)="([^":]+\.(?:js|css))"/g)].map(m => m[1])) {
      const r = await get(port, '/' + asset); ok(r.status === 200, 'GET /' + asset);
    }
    const ev = await get(port, '/events', true), state = JSON.parse(ev.body.replace(/^data: /, '').split('\n\n')[0]);
    ok(ev.status === 200 && state.demo === true && state.projects.length > 0, `GET /events sends state (${state.projects?.length} demo floors)`);
    ok((await get(port, '/nights')).status === 200, 'GET /nights');
    ok((await get(port, '/trophies')).status === 200, 'GET /trophies');
  } catch (e) { ok(false, 'demo server: ' + e.message); console.error(log); }
  finally { child.kill(); }
  console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
  process.exit(failed ? 1 : 0);
})();
