// Integration tests for the review desk and own workspaces, on real git repositories in a temp folder.
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const store = require('../../store'), review = require('../../review'), workspace = require('../../workspace');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-review-')), home = path.join(tmp, 'home'), notices = [];
store.init(home); workspace.init(home); review.init({ notice: m => notices.push(m) });
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function repo(name) {
  const d = path.join(tmp, name); fs.mkdirSync(d); git(d, 'init', '-q'); git(d, 'config', 'user.name', 'Test'); git(d, 'config', 'user.email', 'test@localhost'); git(d, 'config', 'core.autocrlf', 'false');
  fs.writeFileSync(path.join(d, 'a.txt'), 'one\n'); git(d, 'add', '.'); git(d, 'commit', '-qm', 'first'); return fs.realpathSync(d);
}
const refs = (d, p = 'refs/agent-factory/') => git(d, 'for-each-ref', '--format=%(refname) %(objectname)', p).split('\n').filter(Boolean);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('a job’s changes are reviewed, and their pictures survive git gc', async () => {
  const d = repo('gc');
  await review.begin('f', 'agent-1', 'Change a', d);
  fs.writeFileSync(path.join(d, 'a.txt'), 'two\n'); fs.writeFileSync(path.join(d, 'b.txt'), 'new\n');
  const r = await review.end('agent-1');
  assert.strictEqual(r.status, 'open'); assert.deepStrictEqual(r.files.map(f => f.f + ':' + f.s).sort(), ['a.txt:M', 'b.txt:A']);
  const mine = refs(d, `refs/agent-factory/reviews/${r.id}/`);
  assert.deepStrictEqual(mine.map(l => l.split(' ')[1]).sort(), [r.after, r.before].sort(), 'both trees are kept by refs');
  git(d, 'gc', '--prune=now', '-q');
  const shown = await review.show(r.id); assert.match(shown.list.find(f => f.f === 'a.txt').text, /-one\n\+two/);
  await review.act(r.id, 'undo'); assert.strictEqual(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'one\n'); assert.ok(!fs.existsSync(path.join(d, 'b.txt')));
  await review.act(r.id, 'redo'); assert.strictEqual(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'two\n');
});

test('a job that changed nothing leaves nothing behind', async () => { const d = repo('same'); await review.begin('f', 'agent-0', 'Look around', d); assert.equal(refs(d).length, 1); assert.strictEqual(await review.end('agent-0'), null); assert.deepStrictEqual(refs(d), []); });

test('commit refuses files that changed after the review, and commits exactly what was reviewed', async () => {
  const d = repo('commit');
  await review.begin('f', 'agent-2', 'Change a', d); fs.writeFileSync(path.join(d, 'a.txt'), 'reviewed\n'); const r = await review.end('agent-2');
  fs.writeFileSync(path.join(d, 'a.txt'), 'changed later\n');
  await assert.rejects(review.act(r.id, 'commit', 'Take it'), /Changed since you reviewed them.*a\.txt/);
  assert.strictEqual(git(d, 'rev-list', '--count', 'HEAD'), '1', 'nothing was committed');
  fs.writeFileSync(path.join(d, 'a.txt'), 'reviewed\n');
  const b = await review.act(r.id, 'commit', 'Take it'); assert.strictEqual(b.committed, 'Take it');
  assert.strictEqual(git(d, 'show', 'HEAD:a.txt'), 'reviewed');
});

test('a folder that isn’t a git project is skipped without a warning', async () => {
  const d = path.join(tmp, 'plain'); fs.mkdirSync(d); const n = notices.length;
  await review.begin('f', 'agent-3', 'x', d); assert.strictEqual(await review.end('agent-3'), null); assert.strictEqual(notices.length, n);
});

test('a review that can’t be made is listed as failed and reported, not dropped', async () => {
  const d = repo('broken'); await review.begin('f', 'agent-4', 'Break it', d); const n = notices.length;
  fs.renameSync(path.join(d, '.git'), path.join(d, 'git-moved'));
  try {
    const r = await review.end('agent-4');
    assert.strictEqual(r.status, 'failed'); assert.match(r.error, /couldn’t compare the files/); assert.strictEqual(notices.length, n + 1);
    assert.strictEqual(review.forAgent('agent-4').status, 'failed');
    await assert.rejects(review.act(r.id, 'undo'), /couldn’t be made/);
  } finally { fs.renameSync(path.join(d, 'git-moved'), path.join(d, '.git')); }
});

test('a job still open when the factory stopped gets an interrupted review on the next start', async () => {
  const d = repo('crash'); await review.begin('f', 'agent-5', 'Crashed job', d);
  assert.ok(store.get('reviews-open', {})['agent-5'], 'open reviews are on disk');
  fs.writeFileSync(path.join(d, 'a.txt'), 'half done\n');
  // reviews made before refs existed get them on recovery
  const old = store.get('reviews', []).find(r => r.agent === 'agent-1'); delete old.pinned; git(path.join(tmp, 'gc'), 'update-ref', '-d', `refs/agent-factory/reviews/${old.id}/after`);
  await review.recover();
  const r = review.forAgent('agent-5'); assert.ok(r.interrupted); assert.strictEqual(r.files, 1); assert.ok(!review.busy(d));
  assert.strictEqual(refs(path.join(tmp, 'gc'), `refs/agent-factory/reviews/${old.id}/`).length, 2);
});

test('a workspace keeps its base tree with a ref, and drops it when thrown away', async () => {
  const d = repo('space'); const w = await workspace.create('f', 'agent-6-abc', 'Work apart', d);
  fs.writeFileSync(path.join(w.path, 'a.txt'), 'from the workspace\n');
  const got = await workspace.bring('agent-6-abc'); assert.strictEqual(got.files, 1);
  assert.strictEqual(fs.readFileSync(path.join(d, 'a.txt'), 'utf8'), 'from the workspace\n');
  const base = refs(d, 'refs/agent-factory/workspaces/'); assert.strictEqual(base.length, 1); assert.strictEqual(base[0].split(' ')[1], workspace.of('agent-6-abc').base);
  await workspace.close('agent-6-abc'); assert.strictEqual(refs(d, 'refs/agent-factory/workspaces/').length, 0);
});

test('agents in one folder: a job that takes out lines another job added is flagged, a job that adds to them is not', async () => {
  const d = repo('undid'), w = (s) => fs.writeFileSync(path.join(d, 'a.txt'), s);
  await review.begin('f', 'agent-A', 'Add login check', d); w('one\nif (!user.loggedIn) return deny();\n'); const a = await review.end('agent-A');
  assert.deepStrictEqual(a.undid, []);
  await review.begin('f', 'agent-B', 'Add logging', d); w('one\nif (!user.loggedIn) return deny();\nlog("request");\n'); const b = await review.end('agent-B');
  assert.deepStrictEqual(b.undid, [], 'adding next to the other job’s lines is fine');
  await review.begin('f', 'agent-C', 'Simplify handler', d); w('one\nlog("request");\n'); const c = await review.end('agent-C');
  assert.strictEqual(c.undid.length, 1); assert.strictEqual(c.undid[0].title, 'Add login check'); assert.deepStrictEqual(c.undid[0].files, ['a.txt']);
  assert.deepStrictEqual(review.of('f').find(r => r.id === c.id).undid[0].agent, 'agent-A', 'the review desk shows it');
  const recent = review.recent('f', 'agent-D', Date.now() - 864e5).map(r => r.title); assert.ok(recent.includes('Add login check') && recent.includes('Simplify handler'), 'a new job hears what finished lately');
});
