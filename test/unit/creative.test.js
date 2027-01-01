'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { FactoryLife, fresh } = require('../../life/engine'), { settings } = require('../../life/settings');
const { parseReport, registry } = require('../../life/registry');
const output = { headline: 'The Daily Pixel finds its coffee correspondent', paragraphs: ['A tiny celebration by the coffee machine, with an unnecessarily large ribbon.'], citations: ['F1'], interview: [{ speaker: 'E1', text: 'My plant is handling the applause.' }] };
function fixture() {
  let now = 2000000; const calls = [];
  const provider = { configure() {}, tick() {}, view: () => ({}), cancel() {}, close() {}, async generate(o) { calls.push(o); return { text: JSON.stringify(output) }; } };
  const life = new FactoryLife({ provider, now: () => now, nameOf: () => 'Ada', state: { ...fresh(), settings: settings({ enabled: true, agents: { journalist: true }, frequency: 30 }) } });
  const projects = [{ key: 'floor', name: 'shop', agents: [{ id: 'alice', status: 'done' }], lifeTasks: [{ id: 'task', n: 1, agent: 'alice', status: 'check' }] }];
  life.observe(projects); projects[0].lifeTasks[0].status = 'done'; life.observe(projects);
  return { life, projects, provider, calls, advance: ms => { now += ms; } };
}
test('journalist publishes bounded fictional news and interviews with only valid factual citations', async () => {
  const f = fixture(), before = JSON.stringify(f.projects), report = await f.life.generate('journalist', { manual: true });
  assert.equal(report.agent, 'journalist'); assert.equal(report.fictional, true); assert.equal(report.interview[0].name, 'Ada'); assert.match(report.facts[0].fact, /marked done/);
  assert.equal(JSON.stringify(f.projects), before); assert.equal(f.calls[0].key, 'journalist'); assert.ok(f.calls[0].schema.properties.citations.items.enum.includes('F1'));
  assert.equal(f.life.eventsFor('journalist').length, 0); assert.ok(f.life.pending.length, 'gossip still has its own observations');
  await assert.rejects(f.life.generate('journalist', { manual: true }), /repeated report/);
});

test('specialist presence exposes one activity visit and clears it after completion or cancellation', async () => {
  const f = fixture(); let finish; f.provider.generate = () => new Promise(resolve => { finish = resolve; });
  const job = f.life.generate('journalist', { manual: true, floor: 'floor' });
  const visits = f.life.summary().visits; assert.equal(visits.length, 1); assert.equal(visits[0].agent, 'journalist'); assert.equal(visits[0].floor, 'floor');
  assert.deepEqual(Object.keys(visits[0]).sort(), ['agent', 'at', 'floor', 'id']);
  finish({ text: JSON.stringify(output) }); await job; assert.equal(f.life.summary().visits.length, 0);
  const cancelled = f.life.generate('journalist', { manual: true, floor: 'floor' }); f.life.configure({ paused: true }); assert.equal(f.life.summary().visits.length, 0);
  finish({ text: JSON.stringify(output) }); await cancelled; assert.equal(f.life.visits.size, 0);
  f.life.configure({ paused: false }); const reset = f.life.generate('journalist', { manual: true, floor: 'floor' }); f.life.reset(); assert.equal(f.life.summary().visits.length, 0);
  finish({ text: JSON.stringify(output) }); await reset; assert.equal(f.life.state.history.length, 0);
});
test('report validation refuses invented references, overlong prose and unknown interview subjects', () => {
  for (const patch of [{ citations: ['made-up'] }, { paragraphs: ['x'.repeat(241)] }, { interview: [{ speaker: 'E9', text: 'hello' }] }, { execute: 'change project settings' }]) assert.throws(() => parseReport(JSON.stringify({ ...output, ...patch }), [{ ref: 'F1' }], [{ id: 'a', name: 'Ada' }]));
  assert.throws(() => parseReport('not json', [], []));
  assert.equal(registry().get('journalist').cooldown, 1800);
});
test('specialist auto scheduling honors its switch, evidence trigger and cooldown', async () => {
  const f = fixture(); f.life.configure({ agents: { gossip: false } }); f.advance(30001); f.life.tick(); await new Promise(r => setImmediate(r));
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].key, 'journalist');
  f.advance(30001); f.life.tick(); assert.equal(f.calls.length, 1);
});
test('auditor cites measured counters, cannot invent savings and has no operational write surface', async () => {
  const f = fixture(); f.projects[0].agents[0] = { ...f.projects[0].agents[0], tokens: 15000, tools: 30, model: 'claude-opus-4' }; f.life.observe(f.projects); f.life.configure({ agents: { auditor: true } });
  f.provider.generate = async o => { f.calls.push(o); return { text: JSON.stringify({ ...output, interview: [] }) }; };
  const before = JSON.stringify(f.projects), report = await f.life.generate('auditor', { manual: true });
  assert.equal(report.advisory, true); assert.equal(report.fictionalFine.unit, 'imaginary coffee credits');
  assert.ok(report.facts.some(f => /15000 written output tokens/.test(f.fact))); assert.ok(report.facts.some(f => /necessity|suitability/.test(f.fact))); assert.equal(JSON.stringify(f.projects), before);
  assert.ok(f.calls[0].messages[0].content.includes('Never change workflows'));
  f.provider.generate = async () => ({ text: JSON.stringify({ ...output, headline: 'A counter is not a cost', paragraphs: ['T1 records 15000 written output tokens; suitability remains unknown.'], interview: [] }) });
  assert.ok(await f.life.generate('auditor', { manual: true }));
  f.provider.generate = async () => ({ text: JSON.stringify({ ...output, headline: 'Save 90% immediately', interview: [] }) });
  await assert.rejects(f.life.generate('auditor', { manual: true }), /numeric audit claims/);
});
test('a failed specialist respects its cooldown and does not starve other agents', async () => {
  const f = fixture(); f.life.configure({ agents: { gossip: false, radio: true } });
  f.provider.generate = async o => { f.calls.push(o); if (o.key === 'journalist') throw new Error('bad response'); return { text: JSON.stringify(output) }; };
  f.advance(30001); f.life.tick(); await new Promise(r => setImmediate(r));
  assert.equal(f.calls[0].key, 'journalist'); f.advance(30001); f.life.tick(); await new Promise(r => setImmediate(r));
  assert.equal(f.calls[1].key, 'radio'); assert.equal(f.calls.length, 2);
});
module.exports = { fixture, output };
test('HR interviews, welcomes, ceremonies and mediation are fictional scenarios without permission changes', async () => {
  for (const scenario of ['interview', 'welcome', 'ceremony', 'mediation']) {
    const f = fixture(); f.life.configure({ agents: { hr: true } }); const before = JSON.stringify(f.projects);
    const h = await f.life.generate('hr', { manual: true, scenario }); assert.equal(h.scenario, scenario); assert.equal(h.fictional, true); assert.equal(JSON.stringify(f.projects), before);
    assert.equal(JSON.parse(f.calls[0].messages[1].content).scenario, scenario);
  }
  const f = fixture(); f.life.configure({ agents: { hr: true } }); await assert.rejects(f.life.generate('hr', { manual: true, scenario: 'change-permissions' }), /supported fictional scenario/); assert.equal(f.calls.length, 0);
});
test('the advocate marks concerns speculative and cannot block engineering execution', async () => {
  const f = fixture(); f.life.configure({ agents: { advocate: true } }); const before = JSON.stringify(f.projects);
  const report = await f.life.generate('advocate', { manual: true }); assert.equal(report.advisory, true); assert.match(report.label, /Speculative/); assert.equal(JSON.stringify(f.projects), before);
  assert.match(f.calls[0].messages[0].content, /not a verified finding/); assert.match(f.calls[0].messages[0].content, /not source code/);
});
test('Game Master events are typed, contextual and simulation-only', async () => {
  for (const scenario of registry().get('gameMaster').scenarios) {
    const f = fixture(); f.life.configure({ agents: { gameMaster: true } }); const before = JSON.stringify(f.projects);
    const h = await f.life.generate('gameMaster', { manual: true, scenario }); assert.equal(h.fictionalEvent.type, scenario); assert.equal(h.fictionalEvent.fictional, true); assert.equal(JSON.stringify(f.projects), before);
  }
});
test('radio announces supplied activity through the shared local provider', async () => {
  const f = fixture(); f.life.configure({ agents: { radio: true } }); const report = await f.life.generate('radio', { manual: true });
  assert.equal(report.agent, 'radio'); assert.equal(report.fictional, true); assert.equal(f.calls[0].key, 'radio'); assert.match(f.calls[0].messages[0].content, /No music/);
});
