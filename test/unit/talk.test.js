// The manager's conversation: what it says from the facts alone, and which proposals become buttons.
'use strict';
const test = require('node:test'), assert = require('node:assert'), talk = require('../../talk');
const code = { git: true, main: 'main', remote: true, live: { known: false }, spaces: [], tree: [{ title: 'First', at: Date.now() }], dirty: [{ id: 'd1', branch: 'feature/a', n: 2, files: ['a.js', 'b.js'], ask: true }], branches: [{ id: 'b1', name: 'feature/a', n: 1, at: Date.now(), title: 'Add a', pushed: false, ask: true }, { id: 'b2', name: 'feature/c', n: 1, at: Date.now(), title: 'Add c', pushed: true, conflict: 'x.js', ask: true }] };
const agent = (id, o) => ({ id, title: 'Add ' + id, doing: 'Editing', last: Date.now(), files: [], ...o }), floor = o => ({ name: 'shop', about: 'A shop.', agents: [], tasks: [], reviews: [], code, limit: 0, ...o });
test('it names who stopped, what waits for permission and who works', () => {
  const l = talk.now(floor({ agents: [agent('w', { status: 'working', now: 'Run the tests' }), agent('s', { status: 'done', place: { git: 'b1', label: 'Not pushed', text: '' } }), agent('q', { status: 'waiting', doing: 'Needs your approval: git push' })] }));
  assert.match(l[0].text, /is stuck until you answer: Needs your approval: git push/); assert.strictEqual(l[0].do[0].agent, 'q');
  const b = l.find(o => /feature\/a is only on this computer/.test(o.text)); assert.ok(b.text.startsWith(talk.nameOf('s') + ' (Add s) stopped, but')); assert.deepStrictEqual(b.do.map(x => x.what), ['merge', 'push']);
  assert.deepStrictEqual(l.find(o => /conflicts with main/.test(o.text)).do.map(x => x.what), ['fix']); assert.match(l.at(-1).text, /is working on “Add w”. Now: Run the tests/);
});
test('it says so when nothing waits', () => { const l = talk.now(floor({ code: { ...code, dirty: [], branches: [] } })); assert.match(l[0].text, /Nothing needs you right now. All recent work is in main. I can’t see from here whether it is live/); });
test('only proposals that fit the facts become buttons', () => {
  const { refs, text } = talk.facts(floor({ agents: [agent('s', { status: 'done' })] })); assert.match(text, /G3 branch feature\/c/);
  const r = talk.parse('It waits.\n\n>> merge G2\n>> merge G3\n>> merge G9\n>> merge A1\n>> push G2\n>> delete G2\n>> commit G1: Add a\n- >> tell A1: Run the tests', refs);
  assert.deepStrictEqual(r.do.map(o => o.what + (o.id || o.agent)), ['mergeb1', 'pushb1', 'commitd1', 'tells']); assert.strictEqual(r.do[2].message, 'Add a'); assert.strictEqual(r.text, 'It waits.\n\n>> delete G2');
});
test('the names are the ones at the desks', async () => { const fs = require('fs'), path = require('path'), art = fs.readFileSync(path.join(__dirname, '../../public/art.js'), 'utf8'), hash = new Function(/export const hash = (s => \{.*?\});\s*$/m.exec(art)[1].replace(/^/, 'return ')) (); const N = /'([A-Z][^']+)'\.split/.exec(fs.readFileSync(path.join(__dirname, '../../public/names.js'), 'utf8'))[1].split(' '); for (const id of ['a', '11111111-1111', 'zz']) assert.strictEqual(talk.nameOf(id), N[hash('n' + id) % N.length]); });
