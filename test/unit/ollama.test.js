'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), http = require('http');
const { Ollama, request } = require('../../life/ollama'), { settings } = require('../../life/settings');
const model = 'qwen:local', schema = { type: 'object' }, messages = [{ role: 'user', content: 'Hello' }];
const wait = ms => new Promise(r => setTimeout(r, ms));
async function fixture(t, respond) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let b = ''; for await (const chunk of req) b += chunk;
    const body = b ? JSON.parse(b) : null; calls.push({ path: req.url, body });
    const result = respond ? await respond(req.url, body, res) : null;
    if (res.destroyed || result === false) return;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(result || (req.url === '/api/tags' ? { models: [{ name: model, size: 100 }] } : req.url === '/api/ps' ? { models: [] } : req.url === '/api/show' ? { details: {} } : req.url === '/api/generate' ? { done: true } : { done: true, message: { content: '{"lines":[]}' }, eval_count: 5, eval_duration: 1e9, prompt_eval_count: 10 })));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const endpoint = 'http://127.0.0.1:' + server.address().port;
  t.after(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
  return { endpoint, calls };
}
test('local settings reject remote hosts, redirects, secrets, unbounded and unknown options', () => {
  for (const endpoint of ['https://ollama.com', 'http://example.com', 'http://127.0.0.1.evil', 'http://user:pass@localhost:11434', 'http://localhost:11434/proxy', 'file:///tmp/x']) assert.throws(() => settings({ endpoint }));
  for (const patch of [{ outputLength: -1 }, { contextSize: 1e9 }, { keepAlive: -1 }, { enabled: 'yes' }, { agents: { cloud: true } }, { contextSize: NaN }, { model: 'x\ny' }, { apiKey: 'secret' }]) assert.throws(() => settings(patch));
  assert.equal(settings().contextSize, 4096); assert.equal(settings().enabled, false);
});
test('real HTTP mock: serial bounded inference, runtime options, metrics and inactivity unload', async t => {
  let running = 0, peak = 0, now = 1000;
  const f = await fixture(t, async route => { if (route === '/api/chat') { peak = Math.max(peak, ++running); await wait(20); running--; } });
  const p = new Ollama({ settings: { endpoint: f.endpoint, model, enabled: true, keepAlive: 1 }, now: () => now }); t.after(() => p.close());
  await Promise.all(['gossip', 'journalist', 'auditor'].map(key => p.generate({ key, messages, schema })));
  assert.equal(peak, 1); assert.equal(p.view().metrics.completed, 3); assert.equal(p.view().metrics.last.tokensPerSecond, 5);
  const chat = f.calls.find(c => c.path === '/api/chat').body;
  assert.deepEqual(chat.options, { num_ctx: 4096, num_predict: 384, temperature: 0.7, num_thread: 4 }); assert.equal(chat.keep_alive, 1); assert.equal(chat.stream, false); assert.equal(chat.think, false); assert.deepEqual(chat.format, schema);
  now += 1001; await p.pump();
  assert.equal(f.calls.filter(c => c.path === '/api/generate').length, 1); assert.equal(f.calls.at(-1).body.keep_alive, 0);
});
test('pausing cancels in-flight and queued requests; backlog and duplicate requests are bounded', async t => {
  let started; const began = new Promise(r => { started = r; });
  const f = await fixture(t, async route => { if (route === '/api/chat') { started(); await wait(150); } });
  const p = new Ollama({ settings: { endpoint: f.endpoint, model, enabled: true } }); t.after(() => p.close());
  const jobs = [p.generate({ key: 'first', messages, schema })]; await began;
  for (let i = 0; i < 4; i++) jobs.push(p.generate({ key: String(i), messages, schema }));
  const results = Promise.allSettled(jobs);
  await assert.rejects(p.generate({ key: 'overflow', messages, schema }), /queue is full/);
  p.configure({ paused: true });
  assert.ok((await results).every(r => r.status === 'rejected' && r.reason.cancelled));
  assert.equal(p.queue.length, 0); assert.equal(p.view().metrics.cancelled, 1);
  await wait(30); assert.ok(f.calls.some(c => c.path === '/api/generate'));
  await assert.rejects(p.generate({ key: 'disabled', messages, schema }), /disabled or paused/);
});
test('cloud delegation, missing models, malformed JSON and stalled responses fail without fallback', async t => {
  const f = await fixture(t, route => route === '/api/show' ? { remote_host: 'https://ollama.com', remote_model: 'cloud' } : null);
  const p = new Ollama({ settings: { endpoint: f.endpoint, model, enabled: true } }); t.after(() => p.close());
  await assert.rejects(p.generate({ key: 'a', messages, schema }), /cloud host/); assert.ok(!f.calls.some(c => c.path === '/api/chat'));
  p.configure({ model: 'not-installed' }); await assert.rejects(p.generate({ key: 'b', messages, schema }), /not installed/);
  const slow = await fixture(t, async (route, body, res) => { if (route === '/bad') { res.end('not json'); return false; } if (route === '/slow') { await wait(100); return {}; } });
  await assert.rejects(request(slow.endpoint, '/bad'), /invalid JSON/);
  await assert.rejects(request(slow.endpoint, '/slow', {}, { timeout: 15 }), /timed out/);
  const cuda = await fixture(t, (route, body, res) => { res.statusCode = 500; return { error: 'llama-server process has terminated: exit status 0xc0000409: CUDA error' }; });
  await assert.rejects(request(cuda.endpoint, '/api/chat', {}), /local model runner reported a CUDA or memory error/);
  await assert.rejects(p.generate({ key: 'c', messages: [{ role: 'user', content: 'x'.repeat(10000) }], schema }), /too large/);
});
test('selecting a model before first use honors its configured keep-alive', async t => {
  const f = await fixture(t), p = new Ollama({ settings: { endpoint: f.endpoint, model: 'missing', enabled: true, keepAlive: 60 } }); t.after(() => p.close());
  p.configure({ model }); await p.generate({ key: 'first', messages, schema }); await wait(10);
  assert.ok(!f.calls.some(c => c.path === '/api/generate')); assert.ok(p.owned.until > Date.now());
});
