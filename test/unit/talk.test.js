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
test('work the owner asks for becomes a goal, and the manager speaks of it as their own', () => {
  const r = talk.parse('I can do that.\n>> goal: Let customers leave reviews', {}); assert.deepStrictEqual(r.do, [{ what: 'goal', label: 'Yes, do this', text: 'Let customers leave reviews' }]);
  const d = floor({ agents: [agent('g', { status: 'working', me: true })], goals: [{ text: 'Add reviews', state: 'doing', why: '', said: '' }], next: { on: true, state: 'empty', text: '', pieces: [], deploys: [], had: [] }, code: null }); assert.match(talk.facts(d).text, /YOU YOURSELF[\s\S]*GOALS THE OWNER GAVE YOU\n- Add reviews: you are on it/); assert.match(talk.now(d)[0].text, /^I am working on “Add g”/);
});
test('the names are the ones at the desks', async () => { const fs = require('fs'), path = require('path'), art = fs.readFileSync(path.join(__dirname, '../../public/art.js'), 'utf8'), hash = new Function(/export const hash = (s => \{.*?\});\s*$/m.exec(art)[1].replace(/^/, 'return ')) (); const N = /'([A-Z][^']+)'\.split/.exec(fs.readFileSync(path.join(__dirname, '../../public/names.js'), 'utf8'))[1].split(' '); for (const id of ['a', '11111111-1111', 'zz']) assert.strictEqual(talk.nameOf(id), N[hash('n' + id) % N.length]); });

test('what you ask for starts at once, what the manager comes up with waits for your yes', async () => {
  const os = require('os'), fs = require('fs'), path = require('path'), runner = require('../../runner'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'af-talk-')), was = runner.quick, given = []; talk.init(T);
  const d = floor({ next: { on: true, state: 'empty', text: '', pieces: [], deploys: [], had: [] }, code: null }), say = async (result, give) => { runner.quick = async () => ({ out: JSON.stringify({ result }), err: '' }); await talk.ask('k', T, 'Make the header blue', async () => d, () => { }, () => { }, give); return talk.log('k').at(-1); };
  try {
    let m = await say('I start on it now.\n>> start: Make the header blue on every page', async (goal, words) => given.push([goal, words])); assert.deepStrictEqual(given, [['Make the header blue on every page', 'Make the header blue']]); assert.deepStrictEqual(m.do, []); assert.equal(m.text, 'I start on it now.');
    m = await say('An idea:\n>> goal: Add a footer', async () => assert.fail('it waits for you')); assert.equal(m.do[0].what, 'goal');
    m = await say('>> start: Make it blue', async () => { throw new Error('Claude Code isn’t there.'); }); assert.match(m.text, /couldn’t start: Claude Code isn’t there/); assert.equal(m.do[0].what, 'goal', 'a button to try again');
    d.goals = [{ id: 'g1', agent: 'a1', text: 'Make a CV', state: 'answered', why: '', said: 'Which items?' }]; const got = []; m = await say('I go on.\n>> continue B1: Items 1 and 2', async (...x) => got.push(x)); assert.deepStrictEqual(got, [['Items 1 and 2', 'Make the header blue', 'g1', []]]); assert.deepStrictEqual(m.do, []);
    m = await say('>> continue B7: Items 1', async () => assert.fail('there is no such goal')); assert.deepStrictEqual(m.do, []);
    assert.match(talk.facts(d).text, /READY, NOT LIVE YET/);
  } finally { runner.quick = was; talk.init(''); fs.rmSync(T, { recursive: true, force: true }); }
});
test('a finished goal says if it is done, if it is live, and what is left for you', async () => {
  const { outcome } = await import(require('url').pathToFileURL(require('path').join(__dirname, '../../public/outcome.js')).href), g = where => ({ state: 'ready', agent: 'a', text: 'x', where }), v = (state, o) => ({ state, tests: true, text: 'Why.', pieces: [{ state: 'in', agent: 'a' }], ...o }), mine = g({ piece: 'in' });
  let o = outcome(mine, v('ready')); assert.equal(o.title, 'The change is made and tested. It is not live yet.'); assert.match(o.todo, /press Deploy to production/); assert.equal(o.deploy, true); assert.match(outcome(mine, v('ready', { pieces: [{ state: 'in', agent: 'a' }, { state: 'in', agent: 'b' }] })).todo, /Another finished change goes live with it/);
  o = outcome(mine, v('testing')); assert.match(o.todo, /^nothing now/); assert.equal(o.deploy, false); assert.match(outcome(mine, v('untested')).title, /not proven to work/); assert.match(outcome(g({ deploy: 'live', text: '' }), v('empty')).title, /it is live/); assert.match(outcome(g({ piece: 'out', text: 'Clash.' }), v('empty')).title, /left out and not live/);
  assert.match(outcome({ ...g(null), state: 'answered' }, null).title, /Nothing in the project had to change/); for (const s of ['ready', 'testing', 'fixing', 'untested', 'trouble', 'sending']) assert.ok(outcome(mine, v(s)).todo, s);
});
