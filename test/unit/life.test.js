'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { FactoryLife, parseGossip, grounded, fresh, LIMITS } = require('../../life/engine');
const { Observer } = require('../../life/observer'), { settings } = require('../../life/settings');
const project = (status = 'done') => [{ key: 'floor', name: 'shop', agents: [{ id: 'alice', status, role: 'developer', title: 'PASSWORD=SECRET', doing: 'Bearer TOPSECRET' }], lifeTasks: [{ id: 'task', n: 1, status: 'doing', text: 'private code' }] }];
function fixture(extra = {}) {
  let now = 1000, saved;
  const calls = [], provider = { configure() {}, tick() {}, view: () => ({}), cancel() {}, close() {}, async generate(o) { calls.push(o); return { text: JSON.stringify({ lines: [{ speaker: 'E1', text: 'The coffee has ambition.' }, { speaker: 'E2', text: 'It already has a corner desk.' }] }) }; } };
  const life = new FactoryLife({ provider, now: () => now, nameOf: () => 'Ada', state: { ...fresh(), settings: settings({ enabled: true }) }, save: s => { saved = JSON.parse(JSON.stringify(s)); }, ...extra });
  life.observe(project());
  return { life, provider, calls, advance: ms => { now += ms; }, saved: () => saved };
}
test('observer uses actual transitions, seeds without replay, deduplicates and never copies task or tool text', () => {
  const observer = new Observer(), p = project('working'); assert.deepEqual(observer.observe(p, 1000), []);
  p[0].agents[0].status = 'done'; p[0].lifeTasks[0].status = 'failed';
  const e = observer.observe(p, 2000); assert.equal(e.length, 2); assert.match(e[0].fact, /Completion or delivery is not verified/); assert.match(e[1].fact, /failed attempt/);
  assert.deepEqual(observer.observe(p, 3000), []); assert.doesNotMatch(JSON.stringify(e), /SECRET|private|Bearer/);
});
test('gossip is grounded, explicitly fictional and cannot mutate operational state', async () => {
  const f = fixture(), p = project('working'); f.life.observe(p); p[0].agents[0].status = 'done'; f.life.observe(p);
  const before = JSON.stringify(p), h = await f.life.generate('gossip', { manual: true });
  assert.equal(h.fictional, true); assert.ok(h.facts.length); assert.equal(JSON.stringify(p), before);
  const prompt = JSON.stringify(f.calls[0]); assert.doesNotMatch(prompt, /PASSWORD|TOPSECRET|private code|Bearer/); assert.match(prompt, /Completion or delivery is not verified/);
  assert.equal(f.saved().history.length, 1); assert.ok(f.saved().profiles[0].summary.length < 280);
  await assert.rejects(f.life.generate('gossip', { manual: true }), /repeated recent dialogue/);
  assert.equal(f.life.state.history.length, 1);
});
test('structured output refuses invented speakers, bad lengths, duplicate speakers and malformed JSON', () => {
  const people = [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Bea' }];
  for (const v of ['broken', '{}', '{"lines":[{"speaker":"E9","text":"hi"},{"speaker":"E2","text":"hi"}]}', JSON.stringify({ lines: [{ speaker: 'E1', text: 'a'.repeat(181) }, { speaker: 'E2', text: 'x' }] }), JSON.stringify({ lines: [{ speaker: 'E1', text: 'one' }, { speaker: 'E1', text: 'two' }] })]) assert.throws(() => parseGossip(v, people));
});
test('unsupported project claims are rejected in casual dialogue', () => {
  assert.throws(() => grounded([{ text: 'The green test run is perfect.' }], []), /ungrounded/);
  assert.throws(() => grounded([{ text: 'We just shipped the release.' }], [{ type: 'stopped' }]), /unverified delivery/);
  grounded([{ text: 'The coffee is getting ambitious.' }], []);
});
test('automatic gossip obeys cooldown, global pause, individual switch, idle timing and engineering priority', async () => {
  const f = fixture(); f.life.observe(project('working')); f.advance(700000); f.life.tick(); assert.equal(f.calls.length, 0);
  f.life.observe(project('done')); f.life.configure({ paused: true }); f.life.tick(); assert.equal(f.calls.length, 0);
  f.life.configure({ paused: false, agents: { gossip: false } }); f.advance(700000); f.life.tick(); assert.equal(f.calls.length, 0);
  f.life.configure({ agents: { gossip: true } }); f.advance(180001); f.life.tick(); await new Promise(r => setImmediate(r)); assert.equal(f.calls.length, 1);
  f.life.tick(); assert.equal(f.calls.length, 1);
});
test('profiles persist, memory is bounded, reset keeps personalities and late inference cannot resurrect history', async () => {
  const f = fixture(); const traits = f.life.employee('alice').traits;
  await f.life.generate('gossip', { manual: true });
  const restored = new FactoryLife({ state: f.saved(), provider: f.provider }); assert.deepEqual(restored.employee('alice').traits, traits);
  let finish; f.provider.generate = () => new Promise(r => { finish = r; });
  const job = f.life.generate('gossip', { manual: true }); f.life.reset();
  finish({ text: JSON.stringify({ lines: [{ speaker: 'E1', text: 'A new line' }, { speaker: 'E2', text: 'Another line' }] }) }); await job;
  assert.equal(f.life.state.history.length, 0); assert.deepEqual(f.life.employee('alice').traits, traits); assert.equal(f.life.employee('alice').interactions, 0);
  for (let i = 0; i < 700; i++) { const p = project(); p[0].agents[0].status = i % 2 ? 'working' : 'done'; p[0].agents[0].since = i + 1; f.life.observe(p); }
  assert.ok(f.life.state.events.length <= LIMITS.events); assert.ok(f.life.state.seen.length <= LIMITS.seen); assert.ok(f.life.pending.length <= LIMITS.pending);
});
test('low available RAM defers automatic inference while manual CEO generation remains explicit', async () => {
  const f = fixture(); f.provider.view = () => ({ resources: { systemFreeBytes: 300 * 1024 * 1024 } }); f.advance(700000);
  f.life.tick(); assert.equal(f.calls.length, 0); assert.match(f.life.view().deferredReason, /free system RAM/);
  await f.life.generate('gossip', { manual: true }); assert.equal(f.calls.length, 1);
});
test('fake demo workers do not block automatic stories while real workers retain priority', async () => {
  const demo = fixture({ demo: true }); demo.life.observe(project('working')); demo.advance(8001); demo.life.tick(); await new Promise(r => setImmediate(r));
  assert.equal(demo.calls.length, 1); assert.equal(demo.life.view().deferred, false); assert.equal(demo.life.view().demo, true);
  const real = fixture(); real.life.observe(project('working')); real.advance(700000); real.life.tick(); assert.equal(real.calls.length, 0); assert.match(real.life.view().deferredReason, /engineering/);
});
test('activating gossip starts one intro promptly without bypassing real-work or memory guards', async () => {
  const f = fixture(); f.life.configure({ enabled: false }); f.life.configure({ enabled: true }); f.advance(8001); f.life.tick(); await new Promise(r => setImmediate(r)); assert.equal(f.calls.length, 1);
  const limited = fixture(); limited.provider.view = () => ({ resources: { systemFreeBytes: 100 } }); limited.life.configure({ enabled: false }); limited.life.configure({ enabled: true }); limited.advance(8001); limited.life.tick(); assert.equal(limited.calls.length, 0);
});
test('scene payload retains missed dialogue, publishes switches and excludes waiting speakers', async () => {
  const f = fixture(); await f.life.generate('gossip', { manual: true }); f.advance(700000);
  const scene = f.life.summary(); assert.equal(scene.latest.length, 1); assert.equal(scene.agents.gossip, true); assert.ok(scene.people.length <= LIMITS.profiles);
  f.life.observe(project('waiting')); assert.ok(!f.life.people('floor').some(p => p.id === 'alice'));
});
test('one repeated line does not discard two fresh speakers', async () => {
  const f = fixture(); await f.life.generate('gossip', { manual: true });
  const p = project(); p[0].agents.push({ id: 'bea', status: 'done' }); f.life.observe(p);
  f.provider.generate = async () => ({ text: JSON.stringify({ lines: [{ speaker: 'E1', text: 'The coffee has ambition.' }, { speaker: 'E2', text: 'My plant wants a window seat.' }, { speaker: 'E3', text: 'The kettle is considering a corner desk.' }] }) });
  const h = await f.life.generate('gossip', { manual: true }); assert.equal(h.lines.length, 2); assert.ok(h.lines.every(l => l.text !== 'The coffee has ambition.'));
});
