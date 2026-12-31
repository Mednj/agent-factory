// Own workspaces: with this on for a floor, every job started from the factory gets its own git worktree, on its own
// branch, outside your project folder. Agents working at the same time don't touch each other's files or yours, and
// throwing one away never touches anything else. Nothing reaches your folder until you bring it in from the review
// desk: files nobody changed since are copied, others are merged by git, and if git can't merge one, nothing is written.
// This keeps code apart, not programs: an agent can still run commands that reach outside its workspace.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), store = require('./store'), R = require('./review');
let home = ''; exports.init = h => { home = path.join(h, 'worktrees'); };
const data = () => store.get('workspaces', { floors: {}, list: [] }), save = () => store.save('workspaces');
const ME = ['-c', 'user.name=Agent Factory', '-c', 'user.email=agent-factory@localhost'];
// Files git ignores aren't copied (node_modules, .env…), except these, which tell Claude Code how to work in this project.
const CARRY = [path.join('.claude', 'settings.local.json'), 'CLAUDE.local.md'];

exports.on = floor => !!data().floors[floor];
exports.set = (floor, on) => { const d = data(); if (on) d.floors[floor] = true; else delete d.floors[floor]; save(); };
exports.of = agent => data().list.find(w => w.agent === agent && w.status === 'open') || null;
exports.all = () => data().list;
exports.closed = agent => data().list.some(w => w.agent === agent && w.status === 'closed');
const pick = agent => { const w = exports.of(agent); if (!w) throw new Error('This workspace was already thrown away.'); return w; };
let queue = Promise.resolve(); const alone = f => queue = queue.catch(() => { }).then(f);
// After a bring-in, the base is a tree only this file knows about: a ref keeps git's cleanup from deleting it (see review.js).
const refName = w => w.agent.replace(/[^\w-]/g, ''), keepBase = w => R.keep(w.top, `workspaces/${refName(w)}/base`, w.base).catch(e => console.error('Couldn’t protect a workspace base: ' + e.message));

exports.create = (floor, agent, title, cwd, from = '') => // from: a commit to start from (next.js); without it, your files as they are now
  alone(async () => {
  const top = await R.root(cwd).catch(() => ''), head = top && await R.line(top, ['rev-parse', '--verify', '-q', 'HEAD^{commit}']).catch(() => '');
  if (!head) throw new Error('it needs a git project with at least one commit');
  // The starting point is your files as they are now, uncommitted changes included, saved as a commit on top of HEAD.
  // Your branch, staged files and working files are not touched; only a new branch is added.
  const tree = from ? await R.line(top, ['rev-parse', from + '^{tree}']) : await R.picture(top), start = from || await R.line(top, [...ME, 'commit-tree', tree, '-p', head, '-F', '-'], { input: `Agent Factory: the project as it was when this job started\n\n${String(title).slice(0, 500)}\n` });
  const id = agent.replace(/-/g, '').slice(0, 10), branch = 'factory/' + id, where = path.join(home, crypto.createHash('sha1').update(top.toLowerCase()).digest('hex').slice(0, 8), id);
  fs.mkdirSync(path.dirname(where), { recursive: true }); await R.git(top, ['worktree', 'add', '-b', branch, where, start]);
  for (const f of CARRY) try { const from = path.join(top, f); if (fs.existsSync(from)) { fs.mkdirSync(path.dirname(path.join(where, f)), { recursive: true }); fs.copyFileSync(from, path.join(where, f)); } } catch { }
  const w = { agent, floor, top, path: await R.root(where), branch, start, base: tree, title: String(title).slice(0, 160), at: Date.now(), status: 'open', brought: 0 }, d = data(); await keepBase(w);
  d.list = [w, ...d.list.filter(x => x.status === 'open' || Date.now() - x.at < 30 * 864e5)].slice(0, 300); save(); return w;
});

const seen = new Map(); // agent -> { at, v }: a picture of a worktree costs a moment, so the desk reuses it for a few seconds
async function state(w, fresh) {
  const c = seen.get(w.agent); if (!fresh && c && Date.now() - c.at < 8e3 && c.base === w.base) return c.v;
  const now = await R.picture(w.path), files = now === w.base ? [] : await R.changed(w.top, w.base, now), v = { now, files };
  seen.set(w.agent, { at: Date.now(), base: w.base, v }); return v;
}
const brief = (w, s) => ({ agent: w.agent, title: w.title, branch: w.branch, path: w.path, at: w.at, brought: w.brought, busy: R.busy(w.path), files: s.files.length, add: s.files.reduce((n, f) => n + f.add, 0), del: s.files.reduce((n, f) => n + f.del, 0) });
exports.list = async floor => {
  const out = []; for (const w of data().list) if (w.floor === floor && w.status === 'open') {
    if (!fs.existsSync(w.path)) { w.status = 'closed'; save(); continue; } // deleted by hand
    try { out.push(brief(w, await state(w))); } catch (e) { out.push({ ...brief(w, { files: [] }), error: e.message }); }
  } return out;
};
exports.show = async agent => { const w = pick(agent), s = await state(w, true); return { ...brief(w, s), ...await R.diffs(w.top, w.base, s.now, s.files) }; };

async function blob(top, id, f) { // a file's content as it would be written in the folder (line endings and filters applied)
  const p = R.temp(); fs.writeFileSync(p, await R.git(top, ['cat-file', '--filters', '--path=' + f, id])); return p;
}
async function merge3(top, f, base, mine, theirs) { // git's own three-way merge of one file; null if the same lines were changed on both sides
  const t = [await blob(top, mine, f), await blob(top, base, f), await blob(top, theirs, f)];
  try { return await R.git(top, ['merge-file', '-p', ...t]); } catch { return null; } finally { for (const p of t) fs.rmSync(p, { force: true }); }
}
exports.bring = agent => alone(async () => { // the workspace's changes since last time, into your folder
  const w = pick(agent); if (R.busy(w.path)) throw new Error('The agent is still working in this workspace. Wait until it has finished.');
  if (R.busy(w.top)) throw new Error('An agent is working in your project folder. Wait until it has finished.');
  const { now, files } = await state(w, true); if (!files.length) throw new Error('Nothing new to bring in.');
  const before = await R.picture(w.top), copy = [], gone = [], merged = [], clash = [];
  for (const { f } of files) {
    const b = await R.blob(w.top, w.base, f), t = await R.blob(w.top, now, f), m = await R.blob(w.top, before, f);
    if (m === t) continue; // already the same in your folder
    if (m === b) { (t ? copy : gone).push(f); continue; } // you didn't change it since: take the agent's version
    const text = b && t && m ? await merge3(w.top, f, b, m, t) : null; if (text == null) clash.push(f); else merged.push([f, text]);
  }
  if (clash.length) throw new Error(`You and the agent changed the same lines, so I brought in nothing: ${clash.slice(0, 5).join(', ')}${clash.length > 5 ? ` and ${clash.length - 5} more` : ''}. Its work is on branch ${w.branch} if you want to merge it with git yourself.`);
  await R.checkout(w.top, now, copy); for (const f of gone) R.remove(w.top, f);
  for (const [f, text] of merged) { const p = path.join(w.top, f); if (!path.relative(w.top, p).startsWith('..')) fs.writeFileSync(p, text); }
  const r = await R.record({ floor: w.floor, agent: w.agent, title: 'Brought in: ' + w.title, top: w.top, before, after: await R.picture(w.top) });
  w.base = now; w.brought++; await keepBase(w); save(); seen.delete(agent); return { files: copy.length + gone.length + merged.length, merged: merged.length, review: r?.id || null };
});
exports.saved = async w => { await keepBase(w); save(); seen.delete(w.agent); };
exports.close = agent => alone(async () => { // the worktree goes; its branch too, unless the agent committed work on it
  const w = pick(agent); if (R.busy(w.path)) throw new Error('The agent is still working in this workspace. Stop it first.');
  try { await R.git(w.top, ['worktree', 'remove', '--force', w.path]); } catch { fs.rmSync(w.path, { recursive: true, force: true }); await R.git(w.top, ['worktree', 'prune']).catch(() => { }); }
  let kept = ''; try { if (await R.line(w.top, ['rev-parse', '--verify', '-q', 'refs/heads/' + w.branch]) === w.start) await R.git(w.top, ['branch', '-D', w.branch]); else kept = w.branch; } catch { }
  await R.drop(w.top, `workspaces/${refName(w)}/`).catch(() => { });
  w.status = 'closed'; w.closed = Date.now(); save(); seen.delete(agent); return { kept };
});
