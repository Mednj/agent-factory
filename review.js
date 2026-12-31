// The review desk: what exactly did an agent change, and can we take it back?
// Before and after each job we store a picture of the project's files in git's own storage. The project's
// branch, staged files and working files are not touched. Undo restores only files nobody changed since.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawn } = require('child_process'), store = require('./store');
const list = () => store.get('reviews', []), save = () => store.save('reviews');
function git(cwd, args, { index, input, max = 40e6 } = {}) {
  return new Promise((ok, no) => {
    const c = spawn('git', ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=off', ...args], { cwd, windowsHide: true, env: { ...process.env, ...(index ? { GIT_INDEX_FILE: index } : {}), GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1' } }), out = []; let n = 0, err = '';
    const t = setTimeout(() => c.kill(), 90e3); c.stdout.on('data', d => { n += d.length; if (n > max) c.kill(); else out.push(d); }); c.stderr.on('data', d => { err = (err + d).slice(-600); }); c.on('error', e => { clearTimeout(t); no(e); }); c.stdin.on('error', () => { });
    c.on('close', code => { clearTimeout(t); code === 0 ? ok(Buffer.concat(out)) : no(new Error(err.trim() || 'git stopped')); }); c.stdin.end(input || '');
  });
}
const line = async (...a) => (await git(...a)).toString('utf8').trim(), temp = () => path.join(os.tmpdir(), 'agent-factory-' + crypto.randomUUID());
async function root(cwd) { return path.normalize(await line(cwd, ['rev-parse', '--show-toplevel'])); }
// The copied index keeps its age: git reads a file again when it changed as late as the index, and a younger copy would
// hide a change of the same length made right after a checkout.
async function picture(cwd) { // the project's files right now, ignored files left out, as a git tree
  const index = temp(); try { try { const real = path.resolve(cwd, await line(cwd, ['rev-parse', '--git-path', 'index'])); const at = fs.statSync(real).mtimeMs / 1000 - .002; fs.copyFileSync(real, index); fs.utimesSync(index, at, at); } catch { } await git(cwd, ['add', '-A', '--', '.'], { index }); return await line(cwd, ['write-tree'], { index }); }
  finally { fs.rmSync(index, { force: true }); fs.rmSync(index + '.lock', { force: true }); }
}
// Problems are never swallowed: they go to the server's notices (and the console), and a review that couldn't be made
// is still listed, with what went wrong, so a job never looks like it changed nothing when we simply couldn't tell.
let notice = (text) => console.error(text);
exports.init = o => { if (o?.notice) notice = o.notice; };
const problem = (what, e) => { const m = `Review desk: ${what}: ${e?.message || e}`; console.error(m); try { notice(m, 'warn'); } catch { } return m; };
// The pictures are git trees nothing points to, so `git gc` could delete them after a while and undo would break.
// Each review keeps its trees alive with refs of its own, under refs/agent-factory/ (no branch, nothing to push),
// removed when the review leaves the list. Workspaces (workspace.js) keep their base the same way.
const REF = 'refs/agent-factory/';
async function keep(top, name, tree) { if (tree) await git(top, ['update-ref', REF + name, tree]); }
async function drop(top, prefix) {
  const refs = (await line(top, ['for-each-ref', '--format=%(refname)', REF + prefix])).split('\n').filter(Boolean);
  if (refs.length) await git(top, ['update-ref', '--stdin'], { input: refs.map(r => `delete ${r}\n`).join('') });
}
const pin = (r, ...k) => Promise.all(k.map(k => keep(r.top, `reviews/${r.id}/${k}`, r[k]))).then(() => { r.pinned = true; },e => problem('couldn’t protect the saved files of a review from git’s cleanup', e));
// Reviews still being made are kept on disk too: if the factory stops in the middle of a job, the next start still
// compares the folder with the picture taken before it (recover), instead of losing what the agent did.
const O = () => store.get('reviews-open', {}), saveO = () => store.save('reviews-open');
const open = { // agent id -> review still being made
  get: a => O()[a], has: a => Object.hasOwn(O(), a), set: (a, r) => { O()[a] = r; saveO(); }, delete: a => { delete O()[a]; saveO(); }, values: () => Object.values(O()),
};
// space: the branch of the agent's own workspace (workspace.js), when it works there instead of in your folder
exports.begin = async (floor, agent, title, cwd, space = '') => {
  if (open.has(agent)) return; let top; try { top = await root(cwd); } catch { return; } // not a git project: nothing to compare with, and nothing wrong
  try {
    const before = await picture(top), shared = open.values().some(r => r.top === top); for (const r of open.values()) if (r.top === top) r.shared = true;
    const r = { id: crypto.randomUUID(), floor, agent, title, top, before, at: Date.now(), space, shared }; open.set(agent, r); await pin(r, 'before');
  } catch (e) { put({ id: crypto.randomUUID(), floor, agent, title, top, at: Date.now(), done: Date.now(), space, shared: false, files: [], status: 'failed', error: problem('couldn’t take a picture of the files before the job, so its changes can’t be shown or undone here', e) }); }
};
function put(v) {
  const l = list(), i = l.findIndex(x => x.id === v.id); if (i >= 0) l[i] = v; else l.unshift(v);
  if (l.length > 200) for (const old of l.splice(200)) if (old.top && !old.demo) drop(old.top, `reviews/${old.id}/`).catch(() => { }); save(); return v;
}
async function close(r, after, extra = {}) {
  if (after === r.before) { if (!open.has(r.agent)) await drop(r.top, `reviews/${r.id}/`).catch(() => { }); return null; } const v = { ...r, after, files: await changed(r.top, r.before, after), status: 'open', done: Date.now(), ...extra };
  v.undid = await undid(v).catch(() => []); put(v); await pin(v, 'after'); return v;
}
async function lines(top, a, b, f, sign) { // the lines a change added (+) or removed (-) in one file
  const t = (await git(top, ['diff-tree', '-p', '-r', '-U0', '--no-renames', '--no-ext-diff', '--no-textconv', a, b, '--', f], { max: 3e6 })).toString('utf8');
  return new Set(t.split('\n').filter(l => l[0] === sign && !l.startsWith(sign.repeat(3))).map(l => l.slice(1).trim()).filter(l => l.length > 3));
}
// When agents share the folder, one job can take out what another job of the last day put in: lines this job removed
// that the other one had added. The review desk warns you before you keep or commit it.
async function undid(v) {
  const out = [], mine = new Set(v.files.filter(f => f.s !== 'A').map(f => f.f));
  for (const o of list()) {
    if (out.length >= 3) break; if (o.top !== v.top || o.agent === v.agent || o.id === v.id || o.demo || !o.after || o.status === 'undone' || o.done > v.done || v.done - o.done > 864e5) continue;
    const hit = []; for (const f of o.files.map(f => f.f).filter(f => mine.has(f)).slice(0, 20)) try { const added = await lines(v.top, o.before, o.after, f, '+'); if (added.size && [...await lines(v.top, v.before, v.after, f, '-')].some(l => added.has(l))) hit.push(f); } catch { }
    if (hit.length) out.push({ agent: o.agent, title: o.title, files: hit });
  } return out;
}
// What other jobs on this floor finished lately, for a new job that shares the folder with them.
exports.recent = (floor, agent, since) => list().filter(r => r.floor === floor && r.agent !== agent && !r.space && !['undone', 'failed'].includes(r.status) && !r.demo && r.done >= since).slice(0, 6).map(r => ({ title: r.title, files: r.files.map(f => f.f).slice(0, 6) }));
exports.end = async (agent, keepOpen) => {
  const r = open.get(agent); if (!r) return null; if (!keepOpen) open.delete(agent);
  try { return await close(r, await picture(r.top)); }
  catch (e) { return put({ ...r, files: [], status: 'failed', done: Date.now(), error: problem(`couldn’t compare the files after “${String(r.title).slice(0, 80)}”, so its changes can’t be shown or undone here`, e) }); }
};
// After a restart: jobs that were running when the factory stopped get their review now, marked as interrupted,
// and reviews made before their trees were protected get their refs.
exports.recover = async () => {
  const left = open.values(); for (const r of left) {
    open.delete(r.agent);
    try { await close(r, await picture(r.top), { interrupted: true }); } catch (e) { put({ ...r, files: [], status: 'failed', done: Date.now(), interrupted: true, error: problem('couldn’t check a job that was running when the factory stopped', e) }); }
  }
  for (const r of list()) if (!r.pinned && !r.demo && r.top && r.before) {
    try { await keep(r.top, `reviews/${r.id}/before`, r.before); if (r.after) await keep(r.top, `reviews/${r.id}/after`, r.after); } catch { } // gone already, or the project moved
    r.pinned = true;
  } save();
};
// A change made by the factory itself (bringing a workspace into your folder), so you can check, undo or commit it like any other.
exports.record = async ({ floor, agent, title, top, before, after }) => { if (after === before) return null; const v = put({ id: crypto.randomUUID(), floor, agent, title, top, before, after, at: Date.now(), done: Date.now(), shared: false, space: '', files: await changed(top, before, after), status: 'open' }); await pin(v, 'before', 'after'); return v; };
exports.busy = top => [...open.values()].some(o => o.top === top); // a job is running in this folder
async function changed(top, a, b) {
  const names = (await git(top, ['diff-tree', '-r', '--no-renames', '--name-status', '-z', a, b])).toString('utf8').split('\0').filter(Boolean), nums = new Map((await git(top, ['diff-tree', '-r', '--no-renames', '--numstat', '-z', a, b])).toString('utf8').split('\0').filter(Boolean).map(l => { const [p, m, ...f] = l.split('\t'); return [f.join('\t'), [+p || 0, +m || 0]]; })), out = [];
  for (let i = 0; i + 1 < names.length; i += 2) { const f = names[i + 1], [add, del] = nums.get(f) || [0, 0]; out.push({ f, s: names[i][0], add, del }); } return out;
}
const pick = id => { const r = list().find(r => r.id === id); if (!r) throw new Error('This review no longer exists.'); return r; };
const brief = r => ({ id: r.id, agent: r.agent, title: r.title, status: r.status, at: r.done, shared: !!r.shared, space: r.space || '', undid: r.undid || [], files: r.files.length, add: r.files.reduce((n, f) => n + f.add, 0), del: r.files.reduce((n, f) => n + f.del, 0), committed: r.committed || '', error: r.error || '', interrupted: !!r.interrupted });
Object.assign(exports, { keep, drop, REF });
exports.of = floor => list().filter(r => r.floor === floor).slice(0, 12).map(brief);
exports.forAgent = agent => { const r = list().find(r => r.agent === agent); return r ? brief(r) : null; };
exports.touched = agent => { const l = list().filter(r => r.agent === agent && !r.demo && r.top), of = q => l.filter(q).flatMap(r => r.files.map(f => path.join(r.top, f.f))); return { files: of(r => r.status !== 'undone'), undone: of(r => r.status === 'undone'), at: Math.min(...l.map(r => r.at)) }; };
exports.settle = agent => { let n = 0; for (const r of list()) if (r.agent === agent && r.status === 'open') { r.status = 'kept'; n++; } if (n) save(); }; // the next version takes care of it
exports.waiting = floor => list().filter(r => r.floor === floor && r.status === 'open').length;
exports.since = t => list().filter(r => r.done >= t).map(r => ({ ...brief(r), floor: r.floor }));
async function diffs(top, a, b, list) { // the text of each file's change, for the page
  const files = []; for (const f of list.slice(0, 80)) { let text = ''; try { text = (await git(top, ['diff-tree', '-p', '-r', '--no-renames', '--no-ext-diff', '--no-textconv', a, b, '--', f.f], { max: 3e6 })).toString('utf8'); const i = text.indexOf('\n@@'); text = i < 0 ? (/Binary files/.test(text) ? 'A file that isn’t text.' : '') : text.slice(i + 1); } catch { text = 'Too large to show here.'; } files.push({ ...f, text: text.length > 60000 ? text.slice(0, 60000) + '\n… shortened' : text }); }
  return { list: files, more: Math.max(0, list.length - 80) };
}
exports.show = async id => { const r = pick(id); if (r.demo) return { ...brief(r), list: r.demo }; return { ...brief(r), ...await diffs(r.top, r.before, r.after, r.files) }; };
const blob = async (top, tree, f) => { const l = await line(top, ['ls-tree', tree, '--', f]); return l ? l.split(/\s+/)[2] : ''; };
function remove(top, f) { // a file, then the folders it leaves empty
  const p = path.join(top, f); if (path.relative(top, p).startsWith('..')) return; fs.rmSync(p, { force: true });
  for (let d = path.dirname(p); d !== top && d.length > top.length; d = path.dirname(d)) try { fs.rmdirSync(d); } catch { break; }
}
async function checkout(top, tree, files) { // write these files of a picture into the folder
  if (!files.length) return; const index = temp();
  try { await git(top, ['read-tree', tree], { index }); await git(top, ['checkout-index', '-f', '-z', '--stdin'], { index, input: files.join('\0') + '\0' }); } finally { fs.rmSync(index, { force: true }); }
}
Object.assign(exports, { git, line, root, picture, changed, diffs, blob, remove, checkout, temp });
async function swap(r, from, to) { // put files back from one picture to another, if nobody changed them since
  const now = await picture(r.top), stale = []; for (const { f } of r.files) if (await blob(r.top, now, f) !== await blob(r.top, from, f)) stale.push(f);
  if (stale.length) throw new Error(`Changed again since then, so I left everything as it is: ${stale.slice(0, 5).join(', ')}${stale.length > 5 ? ` and ${stale.length - 5} more` : ''}.`);
  const back = [], gone = []; for (const { f } of r.files) (await blob(r.top, to, f) ? back : gone).push(f);
  await checkout(r.top, to, back); for (const f of gone) remove(r.top, f);
}
let queue = Promise.resolve(); const alone = f => queue = queue.catch(() => { }).then(f);
exports.act = (id, what, message) => alone(async () => {
  const r = pick(id); if (r.demo) throw new Error('This is a demo review.'); if (open.values().some(o => o.top === r.top)) throw new Error('An agent is working in this project. Wait until it has finished.');
  if (r.status === 'failed') throw new Error('This review couldn’t be made, so there is nothing here to keep, undo or commit: ' + (r.error || 'no details'));
  if (what === 'keep') r.status = 'kept';
  else if (what === 'undo') { if (r.status === 'undone') throw new Error('Already undone.'); await swap(r, r.after, r.before); r.status = 'undone'; }
  else if (what === 'redo') { if (r.status !== 'undone') throw new Error('Nothing to bring back.'); await swap(r, r.before, r.after); r.status = 'open'; }
  else if (what === 'commit') { // only this review's files, with your message
    if (r.status === 'undone') throw new Error('These changes were undone.'); const m = String(message || '').trim(); if (!m) throw new Error('Write a commit message.'); const names = r.files.map(f => f.f), dirty = new Set((await git(r.top, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all'])).toString('utf8').split('\0').filter(Boolean).map(l => l.slice(3))), todo = names.filter(f => dirty.has(f));
    if (!todo.length) throw new Error('Nothing left to commit: these changes are already committed.');
    // `git commit` takes the files as they are now in the folder, so first make sure they are still exactly what you reviewed.
    const now = await picture(r.top), moved = []; for (const f of todo) if (await blob(r.top, now, f) !== await blob(r.top, r.after, f)) moved.push(f);
    if (moved.length) throw new Error(`Changed since you reviewed them, so I committed nothing: ${moved.slice(0, 5).join(', ')}${moved.length > 5 ? ` and ${moved.length - 5} more` : ''}. Look at them again, or commit with git yourself.`);
    const z = todo.join('\0') + '\0'; await git(r.top, ['add', '-A', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: z }); const mf = temp(); fs.writeFileSync(mf, m); try { await git(r.top, ['commit', '-F', mf, '--only', '--', ...todo.slice(0, 400)]); } finally { fs.rmSync(mf, { force: true }); } r.status = 'kept'; r.committed = m.split('\n')[0].slice(0, 120);
    // A commit hook (a formatter, say) may have changed files on the way in: say so, the commit itself is done.
    const head = await line(r.top, ['rev-parse', 'HEAD^{tree}']), off = []; for (const f of todo.slice(0, 400)) if (await blob(r.top, head, f) !== await blob(r.top, r.after, f)) off.push(f);
    if (off.length) problem('committed, but a commit hook changed what you reviewed', off.slice(0, 5).join(', '));
  } else throw new Error('Unknown action.'); save(); return brief(r);
});
