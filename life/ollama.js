// One bounded, cancellable inference queue for every creative agent. No cloud clients or tools.
'use strict';
const http = require('http'), os = require('os');
const { settings, endpoint } = require('./settings');
const cloud = m => !!(m.remote_host || m.remote_model || /(?:^|[-:])cloud(?:$|[-:])/i.test(m.name || ''));
const stopped = message => Object.assign(new Error(message), { cancelled: true });
function request(base, route, body, { signal, timeout = 5000, max = 256 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(route, endpoint(base));
    if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
    const raw = body === undefined ? null : JSON.stringify(body);
    let done = false;
    const finish = (err, data) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', cancel); err ? reject(err) : resolve(data); };
    const req = http.request(url, { method: raw ? 'POST' : 'GET', headers: raw ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(raw) } : {} }, res => {
      let n = 0, parts = [];
      res.on('data', b => { n += b.length; if (n > max) req.destroy(new Error('Ollama returned more data than Factory Life allows.')); else parts.push(b); });
      res.on('error', e => finish(e));
      res.on('end', () => {
        let data;
        try { data = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return finish(new Error('Ollama returned invalid JSON.')); }
        // Never follow a redirect, download a model, or retry on a different provider.
        if (res.statusCode < 200 || res.statusCode >= 300 || data.error) {
          const detail = String(data.error || 'request refused');
          const message = /cuda|out of memory|requires more system memory/i.test(detail) ? 'The local model runner reported a CUDA or memory error. Free GPU/RAM, or select a smaller local model or context in Factory Life settings.' : detail.slice(0, 240);
          return finish(new Error(`Ollama ${res.statusCode}: ${message}`));
        }
        finish(null, data);
      });
    });
    const cancel = () => req.destroy(stopped('Local inference was cancelled.'));
    const timer = setTimeout(() => req.destroy(new Error(`Ollama timed out after ${Math.round(timeout / 1000)} seconds.`)), timeout);
    req.on('error', e => finish(e.code === 'ECONNREFUSED' ? new Error('Ollama is not running. Start Ollama and check the local address.') : e));
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    req.end(raw);
  });
}
class Ollama {
  constructor(options = {}) {
    this.config = settings(options.settings);
    this.changed = options.changed || (() => {});
    this.now = options.now || Date.now;
    this.request = options.request || request;
    this.queue = []; this.active = null; this.owned = null; this.unloading = false; this.closed = false;
    this.connection = { state: 'checking', error: '', checkedAt: 0, models: [], running: [] };
    this.metrics = { completed: 0, failed: 0, cancelled: 0, last: null };
    this.probe = null; this.probeController = null; this.nextProbe = 0; this.verified = new Set();
  }
  configure(patch) {
    const next = settings(patch, this.config), changed = JSON.stringify(next) !== JSON.stringify(this.config);
    if (!changed) return;
    this.cancel('Factory Life settings changed.');
    const moved = next.endpoint !== this.config.endpoint || next.model !== this.config.model;
    this.config = next;
    if (moved) { this.probeController?.abort(); this.connection = { state: 'checking', error: '', checkedAt: 0, models: [], running: [] }; this.verified.clear(); this.nextProbe = 0; }
    if (!next.enabled || next.paused || moved) this.release = !!this.owned;
    this.changed(); this.pump();
  }
  async check() {
    if (this.probe) return this.probe;
    const base = this.config.endpoint, controller = new AbortController(); this.probeController = controller;
    this.probe = (async () => {
      try {
        const [tags, ps] = await Promise.all([
          this.request(base, '/api/tags', undefined, { signal: controller.signal }),
          this.request(base, '/api/ps', undefined, { signal: controller.signal }),
        ]);
        if (!Array.isArray(tags.models) || !Array.isArray(ps.models)) throw new Error('Ollama returned an unexpected model list.');
        if (base !== this.config.endpoint || this.closed) return;
        this.connection = { state: 'connected', error: '', checkedAt: this.now(),
          models: tags.models.slice(0, 100).map(m => ({ name: String(m.name || m.model).slice(0, 200), bytes: Number(m.size) || 0, local: !cloud(m) && m.size > 0, quantization: String(m.details?.quantization_level || '').slice(0, 30) })),
          running: ps.models.slice(0, 20).map(m => ({ name: String(m.name || m.model).slice(0, 200), bytes: Number(m.size) || 0, vramBytes: Number(m.size_vram) || 0, contextSize: Number(m.context_length) || null, expiresAt: m.expires_at })),
        };
      } catch (e) {
        if (base === this.config.endpoint && !controller.signal.aborted && !this.closed) this.connection = { state: 'offline', error: e.message, checkedAt: this.now(), models: [], running: [] };
      } finally { this.resources = { serverRssBytes: process.memoryUsage().rss, systemFreeBytes: os.freemem(), systemTotalBytes: os.totalmem() }; this.nextProbe = this.now() + 30000; this.changed(); }
    })();
    try { await this.probe; } finally { this.probe = null; }
  }
  generate({ key, messages, schema }) {
    if (this.closed || !this.config.enabled || this.config.paused) return Promise.reject(stopped('Factory Life is disabled or paused.'));
    if (this.queue.length >= 4) return Promise.reject(new Error('The local inference queue is full. Try again after the current conversation.'));
    if (this.active?.key === key || this.queue.some(j => j.key === key)) return Promise.reject(new Error('This creative agent is already waiting or speaking.'));
    // Conservative character budget, plus an output reserve. No transcript context is carried forward.
    const limit = Math.min(7500, Math.max(1000, (this.config.contextSize - this.config.outputLength - 400) * 2));
    if (!Array.isArray(messages) || JSON.stringify(messages).length > limit) return Promise.reject(new Error('The creative prompt is too large for this context setting.'));
    return new Promise((resolve, reject) => { this.queue.push({ key, messages, schema, resolve, reject, at: this.now() }); this.changed(); this.pump(); });
  }
  cancel(why = 'Factory Life paused.') {
    for (const j of this.queue.splice(0)) j.reject(stopped(why));
    this.active?.controller.abort(); this.changed();
  }
  async pump() {
    if (this.active || this.unloading) return;
    if (this.owned && (this.release || !this.queue.length && this.now() >= this.owned.until)) {
      const owner = this.owned; this.owned = null; this.release = false; this.unloading = true;
      try { await this.request(owner.endpoint, '/api/generate', { model: owner.model, keep_alive: 0, stream: false }, { timeout: 5000 }); }
      catch (e) { this.metrics.unloadError = e.message; }
      finally { this.unloading = false; this.nextProbe = 0; this.changed(); }
    }
    if (this.closed || !this.config.enabled || this.config.paused || !this.queue.length) return;
    const j = this.queue.shift(), cfg = { ...this.config }, controller = new AbortController();
    this.active = { key: j.key, at: this.now(), controller }; this.changed();
    try {
      await this.check();
      if (controller.signal.aborted) throw stopped('Local inference was cancelled.');
      const model = this.connection.models.find(m => m.name === cfg.model);
      if (this.connection.state !== 'connected') throw new Error(this.connection.error || 'Ollama is unavailable.');
      if (!model?.local) throw new Error('The selected model is not installed locally. Select an installed local model; Factory Life never uses cloud models.');
      const modelKey = cfg.endpoint + '/' + cfg.model;
      if (!this.verified.has(modelKey)) {
        const info = await this.request(cfg.endpoint, '/api/show', { model: cfg.model }, { signal: controller.signal });
        if (cloud(info)) throw new Error('This Ollama model delegates to a cloud host. Choose a local model.');
        this.verified.add(modelKey);
      }
      if (controller.signal.aborted) throw stopped('Local inference was cancelled.');
      // Mark before sending so a cancelled or timed-out model is still released.
      this.owned = { endpoint: cfg.endpoint, model: cfg.model, until: this.now() + cfg.keepAlive * 1000 };
      const result = await this.request(cfg.endpoint, '/api/chat', {
        model: cfg.model, messages: j.messages, stream: false, think: false, format: j.schema,
        keep_alive: cfg.keepAlive, options: { num_ctx: cfg.contextSize, num_predict: cfg.outputLength, temperature: cfg.temperature, num_thread: 4 },
      }, { signal: controller.signal, timeout: cfg.timeout * 1000, max: 64 * 1024 });
      if (controller.signal.aborted) throw stopped('Local inference was cancelled.');
      if (result.done !== true || result.done_reason === 'length' || typeof result.message?.content !== 'string' || !result.message.content.trim()) throw new Error('The local model did not finish its response. Try a larger output length or a smaller prompt.');
      const last = { at: this.now(), agent: j.key, model: cfg.model, ms: this.now() - this.active.at, loadMs: Math.round((result.load_duration || 0) / 1e6), promptTokens: result.prompt_eval_count || 0, outputTokens: result.eval_count || 0, tokensPerSecond: result.eval_duration > 0 ? Math.round(result.eval_count / result.eval_duration * 1e10) / 10 : null };
      this.metrics.completed++; this.metrics.last = last; this.metrics.error = '';
      j.resolve({ text: result.message.content, metrics: last });
    } catch (e) {
      if (controller.signal.aborted || e.cancelled) { this.metrics.cancelled++; j.reject(stopped('Local inference was cancelled.')); }
      else { this.metrics.failed++; this.metrics.error = e.message; j.reject(e); }
    } finally {
      if (this.owned) this.owned.until = this.now() + cfg.keepAlive * 1000;
      this.active = null; this.nextProbe = 0; this.changed(); this.pump();
    }
  }
  tick() {
    if (this.closed) return;
    if (this.now() >= this.nextProbe && !this.probe) this.check();
    this.pump();
  }
  view() {
    const selected = this.connection.models.find(m => m.name === this.config.model);
    return { ...this.connection, selectedInstalled: !!selected?.local, active: this.active && { agent: this.active.key, at: this.active.at }, queued: this.queue.length, concurrency: 1, unloading: this.unloading,
      metrics: { ...this.metrics }, resources: this.resources || { serverRssBytes: null, systemFreeBytes: null, systemTotalBytes: os.totalmem() } };
  }
  close() { this.closed = true; this.probeController?.abort(); this.cancel('Factory Life closed.'); this.release = true; return this.pump(); }
}
module.exports = { Ollama, request, cloud };
