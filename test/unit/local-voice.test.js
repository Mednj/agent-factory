'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { pathToFileURL } = require('url'), path = require('path');
test('optional radio speech refuses remote voices and uses a local voice only after explicit invocation', async t => {
  const keys = ['window', 'speechSynthesis', 'SpeechSynthesisUtterance', 'addEventListener'], previous = Object.fromEntries(keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  t.after(() => { for (const k of keys) previous[k] ? Object.defineProperty(globalThis, k, previous[k]) : delete globalThis[k]; });
  const spoken = [], voices = [{ name: 'Google remote', lang: 'en-US', localService: false }];
  globalThis.speechSynthesis = { speaking: false, getVoices: () => voices, speak: u => spoken.push(u), cancel() {} };
  globalThis.window = { speechSynthesis: globalThis.speechSynthesis }; globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } }; globalThis.addEventListener = () => {};
  const { sayLocal } = await import(pathToFileURL(path.join(__dirname, '../../public/voice.js')).href);
  assert.equal(spoken.length, 0); assert.equal(sayLocal('Fictional radio. The coffee is warm.'), false); assert.equal(spoken.length, 0);
  voices.push({ name: 'System local', lang: 'en-US', localService: true }); assert.equal(sayLocal('Fictional radio. The coffee is warm.'), true); assert.ok(spoken.length > 0); assert.ok(spoken.every(u => u.voice.localService === true));
});
