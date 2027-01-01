'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { pathToFileURL } = require('url'), path = require('path');
// Rendering is not exercised: these stubs only let us import the real room state functions.
global.window = {}; global.matchMedia = () => ({ matches: false });
global.document = { getElementById: () => ({ getContext: () => ({}) }), addEventListener() {} };
global.addEventListener = () => {};
const modules = Promise.all(['room-presence.js', 'office.js', 'art.js'].map(file => import(pathToFileURL(path.join(__dirname, '../../public', file)).href)));
const project = agents => [{ key: 'floor', agents }], worker = (id, status = 'working') => ({ id, status });

test('existing employees start at their desks or coffee spots without a doorway animation', async () => {
  const [{ RoomPresence }, { scene, sync }, { V }] = await modules; Object.assign(V, { W: 800, H: 480, TOP: 24 });
  const presence = new RoomPresence(), agents = [worker('a'), worker('b', 'done')]; presence.observe(project(agents));
  const s = scene('floor', agents.length); sync(s, agents, id => presence.claimArrival('floor', id));
  const a = s.actors.get('a'), b = s.actors.get('b');
  assert.deepEqual([a.x, a.y], [s.desks[a.desk].sx, s.desks[a.desk].sy]); assert.equal(b.at, 'lounge');
  assert.deepEqual([b.x, b.y], s.spots[b.spot]); assert.equal(a.path.length + b.path.length, 0); assert.equal(a.delay, 0);
  const before = [a.x, a.y, b.x, b.y]; sync(s, agents, id => presence.claimArrival('floor', id)); assert.deepEqual([a.x, a.y, b.x, b.y], before);
});

test('a genuinely new employee enters once, and rebuilding the room does not replay the entrance', async () => {
  const [{ RoomPresence }, { scene, sync, step }] = await modules; let now = 100000; const presence = new RoomPresence(() => now), agents = [worker('a')];
  presence.observe(project(agents)); const s = scene('floor', 2); sync(s, agents, id => presence.claimArrival('floor', id));
  agents.push(worker('new')); presence.observe(project(agents)); sync(s, agents, id => presence.claimArrival('floor', id));
  const a = s.actors.get('new'); assert.deepEqual([a.x, a.y], [s.entry.x, s.entry.y]); assert.ok(a.path.length);
  step(s, 30, 30); assert.equal(a.path.length, 0); assert.deepEqual([a.x, a.y], [s.desks[a.desk].sx, s.desks[a.desk].sy]);
  const rebuilt = scene('floor', 2); sync(rebuilt, agents, id => presence.claimArrival('floor', id)); assert.equal(rebuilt.actors.get('new').path.length, 0);
});

test('resuming work walks from the coffee area to the desk, and stale offscreen arrivals are settled', async () => {
  const [{ RoomPresence }, { scene, sync }] = await modules; let now = 100000; const presence = new RoomPresence(() => now), agents = [worker('a', 'done')];
  presence.observe(project(agents)); const s = scene('floor', 2); sync(s, agents, id => presence.claimArrival('floor', id));
  const a = s.actors.get('a'), coffee = [a.x, a.y]; agents[0].status = 'working'; presence.observe(project(agents)); sync(s, agents, id => presence.claimArrival('floor', id));
  assert.deepEqual([a.x, a.y], coffee); assert.ok(a.path.length); assert.notDeepEqual(coffee, [s.entry.x, s.entry.y]);
  agents.push(worker('offscreen')); presence.observe(project(agents)); now += 20000;
  sync(s, agents, id => presence.claimArrival('floor', id)); assert.equal(s.actors.get('offscreen').path.length, 0);
  presence.observe([]); assert.equal(presence.rooms.size, 0);
});

test('a specialist stays on site for one event and leaves once, including across room reconstruction', async () => {
  const [, { scene, socialize, step }] = await modules;
  const { specialistVisits } = await import(pathToFileURL(path.join(__dirname, '../../public/life-stage.js')).href);
  let now = 100000; specialistVisits.now = () => now;
  const life = { enabled: true, resetAt: 1, agents: { auditor: true }, latest: [] }, world = { life, projects: [{ key: 'floor' }] };
  specialistVisits.ingest(life); const request = { id: 'audit-once', agent: 'auditor', floor: 'floor', at: now };
  specialistVisits.ingest({ ...life, visits: [request] }); const s = scene('floor', 1); socialize(s, world, 0);
  const auditor = s.lifeVisitors.get('auditor'); assert.equal(auditor.stage, 'arriving'); assert.ok(auditor.path.length);
  step(s, 30, 30); step(s, 30, 60); assert.equal(auditor.stage, 'visiting'); assert.equal(auditor.path.length, 0);
  specialistVisits.ingest({ ...life, visits: [{ ...request, id: 'audit-again' }] }); socialize(s, world, 60); assert.equal(s.lifeVisitors.get('auditor'), auditor); assert.equal(auditor.path.length, 0);
  const rebuilt = scene('floor', 1); socialize(rebuilt, world, 60); assert.equal(rebuilt.lifeVisitors.get('auditor').stage, 'visiting'); assert.equal(rebuilt.lifeVisitors.get('auditor').path.length, 0);
  specialistVisits.ingest(life); now += 21000; specialistVisits.ingest(life); socialize(s, world, 90); assert.equal(auditor.stage, 'leaving');
  step(s, 30, 120); socialize(s, world, 120); assert.equal(s.lifeVisitors.size, 0);
});
