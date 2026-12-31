// The night shift's stop rules (team.js), with a fake server: no Claude Code, no real agents.
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os');
const store = require('../../store'), team = require('../../team');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-night-')); store.init(tmp);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0; const running = new Map(), stopped = [], notices = [];
team.init({
  launch: async ({ done }) => { const id = 'agent-' + ++n; running.set(id, done); return id; },
  stop: id => { const done = running.get(id); if (!done) return; running.delete(id); stopped.push(id); done({ ok: false, stopped: true }); },
  busy: () => false, boostOf: () => null, unboost: () => '', limit: () => null, tokens: () => 0, notice: t => notices.push(t), name: () => 'Shop', awake: false, // no Windows keep-awake helper in tests
});
const H = 36e5, at = (h, m = 0) => { const d = new Date(2026, 11, 30, h, m); return +d; };
async function night(stop, floor) {
  team.cancel(); team.add(floor, 'Long task', { mode: 'auto' });
  team.plan({ start: '23:00', end: '07:00', floors: [floor], work: 'board', mode: 'auto', stop });
  team.tick(at(23, 30)); await new Promise(r => setImmediate(r)); // the shift starts and takes the task
  const t = team.board(floor).tasks.find(t => t.status === 'doing'); assert.ok(t, 'the night started the task'); return t;
}

test('"now": tasks still running at the end time are stopped and go back to the board', async () => {
  const t = await night('now', 'f1');
  team.tick(at(23, 30) + 8 * H); // past 07:00
  assert.ok(stopped.includes(t.agent));
  const after = team.board('f1').tasks.find(x => x.id === t.id); assert.strictEqual(after.status, 'todo'); assert.strictEqual(after.why, 'The night shift was over.');
  const r = team.nights()[0]; assert.strictEqual(r.stop, 'now'); assert.deepStrictEqual(r.running.map(x => x.stopped), [true]);
  assert.strictEqual(team.board('f1').auto, false);
});

test('"finish": running work may finish within the grace time, then it is stopped', async () => {
  const t = await night('finish', 'f2'), end = at(23, 30) + 8 * H;
  team.tick(end); assert.ok(!stopped.includes(t.agent), 'not stopped at the end time');
  assert.ok(team.night().draining > end); assert.strictEqual(team.nights()[0].running[0].stopped, false);
  team.tick(end + team.GRACE - 1000); assert.ok(!stopped.includes(t.agent));
  team.tick(end + team.GRACE + 1000); assert.ok(stopped.includes(t.agent), 'stopped when the grace time ran out');
  assert.match(team.board('f2').tasks.find(x => x.id === t.id).why, /extra time ran out/); assert.strictEqual(team.night().draining, 0);
});

test('"finish": a task that ends within the grace time is kept for checking', async () => {
  const t = await night('finish', 'f3'), end = at(23, 30) + 8 * H; team.tick(end);
  const done = running.get(t.agent); running.delete(t.agent); done({ ok: true, text: 'Done.' });
  team.tick(end + team.GRACE + 1000); assert.ok(!stopped.includes(t.agent));
  assert.strictEqual(team.board('f3').tasks.find(x => x.id === t.id).status, 'check');
});

test('ending the shift yourself stops running work at once, whatever the rule', async () => {
  const t = await night('finish', 'f4'); team.cancel();
  assert.ok(stopped.includes(t.agent)); assert.strictEqual(team.board('f4').tasks.find(x => x.id === t.id).why, 'You stopped the night shift.');
});

test('an unknown stop rule is refused', () => {
  team.cancel(); assert.throws(() => team.plan({ start: '23:00', end: '07:00', floors: ['f5'], work: 'board', mode: 'auto', stop: 'never' }), /Choose what happens/);
});
