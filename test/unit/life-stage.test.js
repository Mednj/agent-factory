'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { pathToFileURL } = require('url'), path = require('path');
const stage = import(pathToFileURL(path.join(__dirname, '../../public/life-stage.js')).href);
const story = (id = 'one', floor = 'f1') => ({ id, floor, agent: 'gossip', at: 1, lines: [{ employee: 'a', name: 'Ada', text: 'My coffee is ambitious.' }, { employee: 'b', name: 'Bea', text: 'It already has a corner desk.' }] });
const life = () => ({ enabled: true, agents: { gossip: true, journalist: true, auditor: true, hr: true, advocate: true, gameMaster: true, radio: true }, latest: [story()] });
test('a conversation waits while the menu or another floor is visible, then plays at reading speed', async () => {
  const { LifePlayback } = await stage, playback = new LifePlayback(); playback.ingest(life());
  for (let i = 0; i < 1000; i++) playback.step('f1', .1, false);
  assert.equal(playback.current.get('f1').elapsed, 0); assert.equal(playback.step('f2', .1, true), null);
  assert.equal(playback.step('f1', .1, true).line.employee, 'a');
  for (let i = 0; i < 100; i++) playback.step('f1', .1, true);
  assert.equal(playback.step('f1', .1, true).line.employee, 'b');
});
test('playback is bounded, deduplicated, replayable and resettable', async () => {
  const { LifePlayback } = await stage, playback = new LifePlayback(), data = life();
  playback.ingest(data); playback.ingest(data); assert.equal(playback.queues.get('f1').length, 1);
  playback.replay(story()); assert.equal(playback.queues.get('f1').length, 0); assert.equal(playback.step('f1', .1, true).line.employee, 'a');
  for (let i = 0; i < 300; i++) playback.ingest({ ...data, latest: [story(String(i))] });
  assert.ok(playback.seen.size <= 100); assert.ok(playback.queues.get('f1').length <= 3);
  for (let i = 0; i < 30; i++) playback.ingest({ ...data, latest: Array.from({ length: 6 }, (_, j) => story('floor-' + i + '-' + j, 'floor-' + i + '-' + j)) });
  assert.ok(playback.queues.size <= 100);
  playback.ingest({ ...data, resetAt: 12, latest: [] }); assert.equal(playback.current.size, 0); assert.equal(playback.queues.size, 0);
});
test('important approvals take precedence over speech and individual gossip disable takes effect', async () => {
  const { LifePlayback } = await stage, playback = new LifePlayback(), data = life(); playback.ingest(data);
  assert.equal(playback.step('f1', .1, true, id => id !== 'a').line.employee, 'b');
  playback.ingest({ ...data, agents: { gossip: false } }); assert.equal(playback.step('f1', .1, true), null);
});
test('social routines leave real working agents and approvals untouched but animate demo workers', async () => {
  const { socialPlans } = await stage, actors = ['done', 'asleep', 'working', 'waiting'].map((status, i) => ({ a: { id: String(i), status }, desk: i })), before = JSON.stringify(actors);
  assert.deepEqual(new Set(socialPlans(actors, life(), 1).map(p => p.id)), new Set(['0', '1']));
  const demo = socialPlans(actors.slice(2), life(), 1, true); assert.equal(demo.length, 1); assert.equal(demo[0].id, '2'); assert.equal(JSON.stringify(actors), before);
  assert.equal(socialPlans(actors, { ...life(), enabled: false }, 1).length, 0);
});
test('specialists enter once for new activity, stay through the report and leave without looping', async () => {
  const { SpecialistVisits, visitorRoute } = await stage; let now = 100000; const visits = new SpecialistVisits(() => now), data = { ...life(), latest: [] };
  visits.ingest(data); assert.equal(visits.plans(data, 'f1').length, 0);
  const active = { id: 'audit-request', agent: 'auditor', floor: 'f1', at: now }; visits.ingest({ ...data, visits: [active] });
  let plan = visits.plans(data, 'f1')[0]; assert.equal(plan.id, 'auditor'); assert.equal(visits.plans(data, 'f2').length, 0);
  assert.equal(visits.claimArrival(plan), true); assert.equal(visits.claimArrival(plan), false);
  now += 60000; visits.ingest({ ...data, visits: [active] }); assert.equal(visits.plans(data, 'f1').length, 1);
  const report = { id: 'audit-report', agent: 'auditor', floor: 'f1', headline: 'Coffee ledger' }; visits.ingest({ ...data, latest: [report] });
  plan = visits.plans(data, 'f1')[0]; assert.equal(plan.key, active.id); assert.equal(plan.headline, report.headline); assert.equal(visits.claimArrival(plan), false);
  now += 21000; visits.ingest({ ...data, latest: [report] }); assert.equal(visits.plans(data, 'f1').length, 0);
  now += 100000; visits.ingest({ ...data, latest: [report] }); assert.equal(visits.plans(data, 'f1').length, 0);
  const scene = { key: 'f1', entry: { x: 760, y: 120 }, wall: 106, left: 216, right: 780, ML: 196, spots: [[34, 400], [66, 400], [98, 400]] };
  for (const id of Object.keys(data.agents).filter(id => id !== 'gossip')) assert.ok(visitorRoute(scene, id, { width: 800, height: 480 }).every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test('old reports and already active visits do not replay doorway arrivals on initial load', async () => {
  const { SpecialistVisits } = await stage, visits = new SpecialistVisits(() => 100000), data = life();
  visits.ingest({ ...data, latest: [{ id: 'old', agent: 'hr', floor: 'f1' }], visits: [{ id: 'running', agent: 'auditor', floor: 'f1', at: 90000 }] });
  const plans = visits.plans(data, 'f1'); assert.equal(plans.length, 1); assert.equal(plans[0].id, 'auditor'); assert.equal(visits.claimArrival(plans[0]), false);
  visits.ingest({ ...data, agents: { auditor: false }, visits: [] }); assert.equal(visits.plans(data, 'f1').length, 0);
});
