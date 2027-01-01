'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const culture = require('../../life/culture'), { profile } = require('../../life/personalities'), { fresh, FactoryLife } = require('../../life/engine');
function fixture(n = 3) {
  const state = fresh();
  for (let i = 0; i < n; i++) { const p = profile({ id: 'employee' + i, floor: 'f' + i % 2, department: 'Department ' + i % 2 }, 'Colleague ' + i, 1000); culture.initPerson(p); state.profiles.push(p); culture.department(state, p); }
  return state;
}
const line = p => ({ employee: p.id, name: p.name, text: 'My coffee is ambitious.' });
test('relationships, culture XP, reputation and personality development persist as bounded simulation data', () => {
  const s = fixture(20);
  for (let i = 1; i < 20; i++) culture.interactions(s, [line(s.profiles[0]), line(s.profiles[i])], i * 1000, String(i));
  const p = s.profiles[0]; assert.equal(p.interactions, 19); assert.ok(p.xp >= 20); assert.equal(p.title, 'Coffee Scholar'); assert.ok(p.reputation > 0);
  assert.equal(p.relationships.length, culture.CAPS.relationships); assert.ok(p.relationships.every(r => ['friendship', 'friendly rivalry', 'colleague'].includes(r.kind)));
  assert.ok(p.awards.includes('Coffee conversationalist'));
  const saved = JSON.parse(JSON.stringify(s)), restored = new FactoryLife({ state: saved, provider: { view() {}, close() {} } });
  assert.deepEqual(restored.employee(p.id).relationships, p.relationships); assert.equal(restored.employee(p.id).xp, p.xp);
});
test('real milestones only grant fictional achievements and never rewrite the operational event', () => {
  const s = fixture(), e = { id: 'actual', type: 'task_done', floor: 'f0', actor: 'employee0', fact: 'Task marked done.' }, before = JSON.stringify(e);
  culture.milestone(s, e, 2000); assert.equal(s.profiles[0].xp, 15); assert.equal(s.culture.departments[0].points, 10); assert.equal(JSON.stringify(e), before);
  assert.ok(s.profiles[0].awards.includes('Milestone cheerleader'));
  assert.equal(s.profiles[1].xp, 0);
});
test('monthly HR awards are deterministic and issued only once per month', () => {
  const s = fixture(), now = Date.UTC(2027, 0, 3); s.profiles[1].xp = 50;
  const plan = culture.ceremonyPlan(s, s.profiles, now); assert.equal(plan.employee, 'employee1');
  const entry = { id: 'ceremony', agent: 'hr', scenario: 'ceremony', at: now, headline: 'Applause', interview: [] };
  culture.report(s, entry, s.profiles, plan); culture.report(s, entry, s.profiles, plan);
  assert.equal(s.culture.monthAwards.length, 1); assert.equal(s.profiles[1].xp, 60); assert.equal(culture.ceremonyPlan(s, s.profiles, now), null);
});
test('department competitions score only culture milestones and finish without any execution callback', () => {
  const s = fixture(), e = { id: 'cup', agent: 'gameMaster', scenario: 'competition', at: 1000, headline: 'Pixel cup', interview: [] };
  culture.report(s, e, s.profiles, null); assert.equal(s.culture.competitions[0].state, 'running');
  culture.milestone(s, { type: 'task_done', floor: 'f1', actor: 'employee1' }, 2000);
  assert.equal(culture.tick(s, 10000), false); assert.equal(culture.tick(s, 901001), true);
  assert.deepEqual(s.culture.competitions[0].winners, ['Department 1']); assert.ok(s.culture.departments[1].awards.includes('Department pixel cup'));
});
test('culture events, competitions, awards and satisfaction have hard bounds; reset retains traits only', () => {
  const s = fixture();
  for (let i = 0; i < 80; i++) culture.report(s, { id: String(i), agent: 'gameMaster', scenario: 'competition', at: i, headline: 'A tiny cup', interview: [] }, s.profiles, null);
  assert.equal(s.culture.events.length, culture.CAPS.events); assert.equal(s.culture.competitions.length, culture.CAPS.competitions); assert.ok(s.profiles.every(p => p.satisfaction <= 100));
  const life = new FactoryLife({ state: s, provider: { view() {}, cancel() {}, close() {} } }), traits = { ...s.profiles[0].traits }; life.reset();
  assert.equal(life.state.culture.events.length, 0); assert.equal(life.state.culture.competitions.length, 0); assert.equal(life.state.profiles[0].xp, 0); assert.deepEqual(life.state.profiles[0].traits, traits);
  const old = { ...fresh(), version: 1 }; delete old.culture; assert.deepEqual(new FactoryLife({ state: old }).state.culture, culture.freshCulture());
});
test('malformed simulation records are dropped without stopping the factory', () => {
  const s = fresh(); s.profiles = [null, { id: 'broken' }]; s.history = [null, { id: 'broken' }]; s.culture = { departments: [null], events: [null], competitions: [null], monthAwards: [null] };
  const life = new FactoryLife({ state: s }); assert.deepEqual(life.state.profiles, []); assert.deepEqual(life.state.history, []); assert.deepEqual(life.state.culture, culture.freshCulture());
});
