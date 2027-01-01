// Factory Life has its own settings. These never reach runner.js or project settings.
'use strict';
const PREFERRED_MODEL = 'hf.co/Qtensor/Qwen3.5-9B-qtensor-GGUF:IQ4_XS';
const DEFAULTS = Object.freeze({
  enabled: false, paused: false, endpoint: 'http://localhost:11434', model: PREFERRED_MODEL,
  contextSize: 4096, outputLength: 384, temperature: 0.7, keepAlive: 60, timeout: 120,
  frequency: 180, idleFrequency: 600, humor: 0.7, yieldWhileBusy: true,
  agents: Object.freeze({ gossip: true, journalist: false, auditor: false, hr: false, advocate: false, gameMaster: false, radio: false }),
});
function endpoint(value) {
  let u;
  try { u = new URL(value); } catch { throw new Error('Use a local Ollama address, such as http://localhost:11434.'); }
  if (u.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) || u.username || u.password || u.search || u.hash || u.pathname !== '/')
    throw new Error('Factory Life only connects to Ollama on this computer (HTTP loopback, without a path or credentials).');
  return u.origin;
}
function settings(patch = {}, previous = DEFAULTS) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid Factory Life settings.');
  const out = { ...DEFAULTS, ...previous, agents: { ...DEFAULTS.agents, ...previous.agents } };
  const ranges = { contextSize: [1024, 8192], outputLength: [64, 1024], temperature: [0, 1.5], keepAlive: [0, 600], timeout: [10, 300], frequency: [30, 3600], idleFrequency: [60, 7200], humor: [0, 1] };
  for (const [k, v] of Object.entries(patch)) {
    if (!Object.hasOwn(DEFAULTS, k)) throw new Error('Unknown Factory Life setting: ' + k);
    if (['enabled', 'paused', 'yieldWhileBusy'].includes(k)) {
      if (typeof v !== 'boolean') throw new Error(k + ' must be on or off.');
      out[k] = v;
    } else if (ranges[k]) {
      const [min, max] = ranges[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (!['temperature', 'humor'].includes(k) && !Number.isInteger(v))) throw new Error(`${k} must be between ${min} and ${max}.`);
      out[k] = v;
    } else if (k === 'endpoint') out[k] = endpoint(v);
    else if (k === 'model') {
      if (typeof v !== 'string' || !v.trim() || v.length > 200 || /[\s\x00-\x1f]/.test(v)) throw new Error('Choose an installed Ollama model.');
      out.model = v;
    } else if (k === 'agents') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Invalid creative agent switches.');
      for (const [id, on] of Object.entries(v)) {
        if (!Object.hasOwn(DEFAULTS.agents, id) || typeof on !== 'boolean') throw new Error('Unknown creative agent or invalid switch.');
        out.agents[id] = on;
      }
    }
  }
  return out;
}
module.exports = { DEFAULTS, PREFERRED_MODEL, settings, endpoint };
