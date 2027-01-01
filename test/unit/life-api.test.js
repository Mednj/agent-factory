// Real HTTP server + fake Ollama + isolated sessions/store. No Claude processes or real user data.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net');
const { spawn } = require('child_process');
const root = path.join(__dirname, '../..'), wait = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
test('Factory Life HTTP controls require the order key, persist and never change real boards', { timeout: 30000 }, async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-life-')), cfg = path.join(tmp, 'claude'), home = path.join(tmp, 'home'), project = path.join(tmp, 'project');
  fs.mkdirSync(project); fs.mkdirSync(path.join(cfg, 'projects', 'one'), { recursive: true });
  const id = '11111111-2222-3333-4444-555555555555';
  fs.writeFileSync(path.join(cfg, 'projects', 'one', id + '.jsonl'), [
    { type: 'user', cwd: project, timestamp: new Date().toISOString(), message: { role: 'user', content: 'SECRET_TOKEN=do-not-send private source code' } },
    { type: 'assistant', timestamp: new Date().toISOString(), message: { model: 'test', content: [{ type: 'text', text: 'Finished.' }] } },
  ].map(JSON.stringify).join('\n') + '\n');
  let prompt = '';
  const mock = http.createServer(async (req, res) => {
    let b = ''; for await (const d of req) b += d;
    if (req.url === '/api/chat') prompt = b;
    const body = req.url === '/api/tags' ? { models: [{ name: 'local:test', size: 10 }] } : req.url === '/api/ps' ? { models: [] } : req.url === '/api/show' ? {} : { done: true, message: { content: JSON.stringify({ lines: [{ speaker: 'E1', text: 'The printer wants a performance review.' }, { speaker: 'E2', text: 'It has excellent paper references.' }] }) } };
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body));
  });
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  const port = await freePort(), base = 'http://127.0.0.1:' + port, key = 'test-order-key'; let child;
  async function start() {
    let log = '';
    child = spawn(process.execPath, ['server.js', '--dir', cfg, '--port', String(port)], { cwd: root, windowsHide: true, env: { ...process.env, AGENT_FACTORY_HOME: home, FACTORY_KEY: key }, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', b => { log += b; }); child.stderr.on('data', b => { log += b; });
    for (let n = 0; n < 100; n++) { try { const r = await fetch(base + '/life'); if (r.ok) return; } catch {} if (child.exitCode != null) break; await wait(50); }
    throw new Error('Isolated server did not start: ' + log.replaceAll(key, '[test key]'));
  }
  async function stop() { if (child && child.exitCode == null) { const closed = new Promise(r => child.once('close', r)); child.kill(); await closed; } }
  t.after(async () => { await stop(); mock.closeAllConnections(); await new Promise(r => mock.close(r)); assert.ok(path.resolve(tmp).startsWith(path.resolve(os.tmpdir()) + path.sep + 'af-life-')); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 }); });
  const post = (what, body, suppliedKey = key) => fetch(base + '/act/' + what, { method: 'POST', headers: { Origin: base, 'X-Factory-Key': suppliedKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const act = async (what, body) => { const r = await post(what, body), d = await r.json(); assert.equal(r.status, 200, d.error); return d; };
  await start();
  assert.equal((await post('life_settings', { settings: { enabled: true } }, '')).status, 403);
  await act('life_settings', { settings: { enabled: true, endpoint: 'http://127.0.0.1:' + mock.address().port, model: 'local:test', frequency: 3600, keepAlive: 0 } });
  const state = await (await fetch(base + '/life')).json(); assert.equal(state.profiles.length, 2);
  const floor = state.profiles[0].floor;
  await act('task_add', { floor, text: 'A real board task', mode: 'acceptEdits' });
  const before = fs.readFileSync(path.join(home, 'board.json'), 'utf8');
  const h = await act('life_generate', { agent: 'gossip', floor }); assert.equal(h.fictional, true); assert.equal(h.lines.length, 2);
  assert.doesNotMatch(prompt, /SECRET_TOKEN|private source code|A real board task/);
  assert.equal((await (await fetch(base + '/life/employee?id=' + id)).json()).interactions, 1);
  await act('life_settings', { settings: { paused: true } }); assert.equal((await post('life_generate', {})).status, 400);
  await act('life_reset', {}); assert.equal(fs.readFileSync(path.join(home, 'board.json'), 'utf8'), before);
  await stop(); await start();
  const restored = await (await fetch(base + '/life')).json(); assert.equal(restored.settings.model, 'local:test'); assert.equal(restored.settings.paused, true); assert.equal(restored.history.length, 0); assert.deepEqual(restored.profiles[0].traits, state.profiles[0].traits);
  await stop(); fs.writeFileSync(path.join(home, 'factory-life.json'), 'null'); await start();
  const recovered = await (await fetch(base + '/life')).json(); assert.equal(recovered.settings.enabled, false); assert.equal(fs.readFileSync(path.join(home, 'board.json'), 'utf8'), before);
});
