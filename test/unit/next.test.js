// The next version on real git repositories: pieces of several agents, clashes, tests, repairs, deploying and going back.
'use strict';
const test = require('node:test'), fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process'), assert = require('node:assert');
const store = require('../../store'), next = require('../../next'), ship = require('../../ship'), workspace = require('../../workspace'), R = require('../../review');
const T = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'af-next-'))), hub = path.join(T, 'hub.git'), a = path.join(T, 'a'), other = path.join(T, 'other');
const sh = (d, ...x) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...x], { cwd: d, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(), put = (d, f, s) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); }, read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8'), commit = (d, m) => { sh(d, 'add', '-A'); sh(d, 'commit', '-qm', m); };
const notices = [], jobs = [], landed = []; let n = 0; const F = 'floor';
store.init(path.join(T, 'home')); workspace.init(path.join(T, 'home')); ship.own = () => ({ dirs: new Set([...workspace.all().map(w => path.normalize(w.path)), ...next.dirs()]), branches: new Set(workspace.all().map(w => w.branch)) });
let agentDoes = () => { }, rules = { test: 'allow', install: 'ask' };
async function job(title, work, id = 'agent-' + ++n, lay) { // what the server does for one job
  let w = workspace.of(id); if (w) await next.refresh(F, a, w); else w = await workspace.create(F, id, title, a, await next.start(F, a)); if (lay) await next.lay(w, lay.tree, lay.under); await work(w.path); return [id, () => next.add(F, a, w, { agent: id, title, said: title + ' works.' }), w];
}
const done = async (...x) => { const [id, add] = await job(...x); await add(); return id; };
next.init(path.join(T, 'home'), { notice: t => notices.push(t), name: () => 'Shop', rule: r => rules[r], sandboxed: () => false, changed() { }, sync() { }, active: () => false, space: x => workspace.of(x), saved: w => workspace.saved(w), landed: (f, l) => landed.push(...l),
  launch: async o => { jobs.push(o); const [id, add] = await job(o.title, d => agentDoes(d, o), o.id, o); o.begun(id); setImmediate(() => add().then(() => { o.finished = true; })); return id; } });
const settle = async () => { for (let i = 0; i < 40; i++) { await next.advance(F, a, true); await new Promise(r => setTimeout(r, 30)); const s = next.view(F).state; if (!['testing', 'fixing', 'building'].includes(s)) return next.view(F); } return next.view(F); };
test.after(async () => { for (let i = 0; ; i++) try { fs.rmSync(T, { recursive: true, force: true, maxRetries: 5 }); return; } catch (e) { if (i > 40) throw e; await new Promise(r => setTimeout(r, 250)); } });
sh(T, 'init', '-q', '--bare', '-b', 'main', hub); sh(T, 'clone', '-q', hub, a); for (const [k, v] of [['user.name', 'T'], ['user.email', 't@t'], ['core.autocrlf', 'false']]) sh(a, 'config', k, v); sh(a, 'checkout', '-q', '-B', 'main');
put(a, 'package.json', JSON.stringify({ name: 'x', scripts: { test: 'node check.js' } })); put(a, 'check.js', "const fs=require('fs');const t=fs.readFileSync('app.txt','utf8');if(/<<<<|bug/.test(t)||fs.existsSync('bad.txt'))throw new Error('the app is broken')\n"); put(a, 'app.txt', 'one\ntwo\nthree\nfour\nfive\nsix\nseven\n'); put(a, 'old.txt', 'old'); commit(a, 'First'); sh(a, 'push', '-q', 'origin', 'main');

test('two agents at the same time: both pieces land in one tested version, and nothing else moves', async () => {
  put(a, 'mine.txt', 'my own unfinished file'); const x = await job('Add search', d => { put(d, 'search.txt', 's'); put(d, 'app.txt', read(d, 'app.txt').replace('one', 'ONE')); }), y = await job('Faster page', d => { put(d, 'app.txt', read(d, 'app.txt').replace('seven', 'SEVEN')); fs.rmSync(path.join(d, 'old.txt')); });
  await x[1](); await settle(); await y[1](); assert.notEqual(next.view(F).state, 'ready', 'new work is never shown as tested before it is'); const v = await settle(); assert.equal(v.state, 'ready', JSON.stringify(v)); assert.equal(v.tests, true); assert.deepEqual(v.pieces.map(p => p.title), ['Add search', 'Faster page']); assert.equal(sh(a, 'status', '--porcelain'), '?? mine.txt'); assert.equal(sh(hub, 'rev-list', '--count', 'main'), '1'); assert.ok(!fs.existsSync(path.join(x[2].path, 'mine.txt')), 'your unfinished files stay out');
  assert.match(notices.at(-1), /passed their tests/);
});
test('an agent that goes on gets the others’ work first', async () => { const w = workspace.of('agent-1'); await next.refresh(F, a, w); assert.match(read(w.path, 'app.txt'), /ONE[\s\S]*SEVEN/); });
test('deploy sends exactly what was shown, and your folder follows', async () => {
  const v = next.view(F); await assert.rejects(next.deploy(F, a, { tree: 'x' }), /finished since you looked/); await next.deploy(F, a, { tree: v.tree }); assert.equal(sh(hub, 'show', 'main:app.txt').split('\n')[0], 'ONE'); assert.equal(read(a, 'app.txt'), 'ONE\ntwo\nthree\nfour\nfive\nsix\nSEVEN\n'); assert.ok(!fs.existsSync(path.join(a, 'old.txt'))); assert.equal(read(a, 'mine.txt'), 'my own unfinished file'); assert.equal(sh(a, 'status', '--porcelain'), '?? mine.txt');
  assert.deepEqual(landed, ['agent-1', 'agent-2']); assert.equal(next.view(F).pieces.length, 0); assert.equal(sh(hub, 'log', '--format=%s', 'main').split('\n')[0], 'Faster page');
});
test('going back gives production the files it had before', async () => { const d = next.view(F).deploys[0]; assert.ok(d.can); await next.undo(F, a, d.id); assert.equal(sh(hub, 'rev-parse', 'main^{tree}'), sh(hub, 'rev-parse', 'main~3^{tree}')); assert.equal(read(a, 'old.txt'), 'old'); assert.equal(next.view(F).deploys[0].can, false); });
test('two agents change the same line: one of them fits it together', async () => {
  const x = await job('Say hello', d => put(d, 'app.txt', read(d, 'app.txt').replace('two', 'hello'))), y = await job('Say goodbye', d => put(d, 'app.txt', read(d, 'app.txt').replace('two', 'goodbye'))); await x[1](); await y[1]();
  agentDoes = (d, o) => { assert.match(o.text, /conflict markers/); assert.match(read(d, 'app.txt'), /<{7}[\s\S]*hello[\s\S]*goodbye[\s\S]*>{7}/); put(d, 'app.txt', read(d, 'app.txt').replace(/<{7}[\s\S]*>{7}.*\n/, 'hello and goodbye\n')); };
  jobs.length = 0; const v = await settle(); assert.equal(v.state, 'ready', JSON.stringify(v)); assert.equal(jobs.length, 1); assert.equal(jobs[0].id, y[0], 'the agent that knows this work'); assert.equal(sh(a, 'show', v.tree + ':app.txt').split('\n')[1], 'hello and goodbye'); assert.equal(v.n, 2);
});
test('failing tests are repaired by an agent', async () => { await done('Add a bug', d => put(d, 'app.txt', read(d, 'app.txt') + 'bug\n')); jobs.length = 0; agentDoes = (d, o) => { assert.match(o.text, /the app is broken/); put(d, 'app.txt', read(d, 'app.txt').replace('bug\n', 'fine\n')); }; const v = await settle(); assert.equal(v.state, 'ready', JSON.stringify(v)); assert.equal(jobs.length, 1); assert.equal(v.n, 3); });
test('what nobody can repair stays out, and the rest is still ready', async () => { await done('Break it', d => put(d, 'bad.txt', 'x')); jobs.length = 0; agentDoes = () => { }; const v = await settle(); assert.equal(v.state, 'ready', JSON.stringify(v)); assert.equal(jobs.length, 3); const p = v.pieces.find(p => p.title === 'Break it'); assert.equal(p.state, 'out'); assert.match(p.why, /tests/); assert.match(notices.at(-2), /left “Break it” out/); });
test('someone else changed production: it is put together and tested again before anything goes out', async () => {
  sh(T, 'clone', '-q', hub, other); put(other, 'else.txt', 'e'); commit(other, 'Elsewhere'); sh(other, 'push', '-q', 'origin', 'main'); const was = sh(hub, 'rev-parse', 'main'); await assert.rejects(next.deploy(F, a, { tree: next.view(F).tree }), /Production changed/); assert.equal(sh(hub, 'rev-parse', 'main'), was);
  const v = await settle(); assert.equal(v.state, 'ready'); fs.rmSync(path.join(a, 'mine.txt')); put(a, 'app.txt', 'my own change\n'); await next.deploy(F, a, { tree: v.tree }); assert.equal(read(a, 'app.txt'), 'my own change\n', 'your own change is never overwritten'); assert.match(sh(hub, 'ls-tree', '--name-only', 'main'), /else\.txt/); sh(a, 'checkout', '-q', '.'); sh(a, 'pull', '-q', 'origin', 'main');
});
test('earlier work on a branch and loose files can come along', async () => {
  sh(a, 'checkout', '-qb', 'feature/old'); put(a, 'feature.txt', 'f'); commit(a, 'An earlier feature'); put(a, 'loose.txt', 'l'); const s = await ship.look(a, {}); await next.include(F, a, s.branches.find(b => b.name === 'feature/old').id); await next.include(F, a, s.dirty[0].id); const v = await settle(); assert.equal(v.state, 'ready', JSON.stringify(v)); assert.match(sh(a, 'ls-tree', '--name-only', v.tree), /feature\.txt\nloose\.txt/); await next.deploy(F, a, { tree: v.tree }); assert.equal(read(a, 'loose.txt'), 'l'); fs.rmSync(path.join(a, 'loose.txt')); sh(a, 'checkout', '-q', 'main');
});
test('your folder keeps up with what others published, also when it already holds the same files', async () => {
  sh(other, 'pull', '-q', 'origin', 'main'); put(other, 'news.txt', 'n'); put(other, 'same.txt', 's'); commit(other, 'News'); sh(other, 'push', '-q', 'origin', 'main'); put(a, 'same.txt', 's'); put(a, 'keep.txt', 'k'); await ship.look(a, { fetch: 'now' }); assert.equal(await next.sync(F, a), true); assert.equal(read(a, 'news.txt'), 'n'); assert.equal(sh(a, 'status', '--porcelain'), '?? keep.txt'); fs.rmSync(path.join(a, 'keep.txt'));
});
test('possible secrets never go out', async () => { await done('Add keys', d => put(d, '.env', 'KEY=1')); const v = await settle(), was = sh(hub, 'rev-parse', 'main'); await assert.rejects(next.deploy(F, a, { tree: v.tree }), /passwords or keys/); assert.equal(sh(hub, 'rev-parse', 'main'), was); const p = v.pieces.find(p => p.title === 'Add keys'); next.out(F, p.id); next.drop(F, p.id); });
test('tests that already failed before are not blamed on the new work, and it says so', async () => {
  put(a, 'bad.txt', 'x'); commit(a, 'Broken before'); sh(a, 'push', '-q', 'origin', 'main'); await done('Fine work', d => put(d, 'fine.txt', 'x')); jobs.length = 0; const v = await settle(); assert.equal(v.state, 'untested'); assert.match(v.text, /already failed/); assert.equal(jobs.length, 0); await assert.rejects(next.deploy(F, a, { tree: v.tree }), /not passed/); await next.deploy(F, a, { tree: v.tree, anyway: true });
});
test('a project without tests is never called safe', async () => { rules.test = 'ask'; await done('More', d => put(d, 'more.txt', 'x')); const v = await settle(); assert.equal(v.state, 'untested'); assert.match(v.text, /couldn’t test/); });
test('it finds how to test a project', () => { const d = path.join(T, 'p'); put(d, 'package.json', '{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}'); assert.deepEqual(next.checks(d), []); put(d, 'web/package.json', '{"scripts":{"test":"vitest","build":"vite build"}}'); put(d, 'api/pom.xml', ''); assert.deepEqual(next.checks(d).map(c => c.in + ': ' + c.cmd), ['api: mvn -q -B test', 'web: npm test', 'web: npm run build']); });

test('a program that the tests leave running doesn’t keep the check waiting', async () => {
  const f = path.join(T, 'leave.js'); fs.writeFileSync(f, "const c = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] }); c.unref(); console.log('tests passed, left ' + c.pid); process.exit(0);");
  const t = Date.now(), r = await next._test.sh(`"${process.execPath}" "${f}"`, T); assert.equal(r.good, true); assert.match(r.out, /tests passed/); assert.ok(Date.now() - t < 12e3);
  process.kill(+/left (\d+)/.exec(r.out)[1]); // it would keep this test's folder open on Windows
});
