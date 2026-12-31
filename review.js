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
async function picture(cwd) { // the project's files right now, ignored files left out, as a git tree
  const index = temp(); try { try { const real = path.resolve(cwd, await line(cwd, ['rev-parse', '--git-path', 'index'])); fs.copyFileSync(real, index); } catch { } await git(cwd, ['add', '-A', '--', '.'], { index }); return await line(cwd, ['write-tree'], { index }); }
  finally { fs.rmSync(index, { force: true }); fs.rmSync(index + '.lock', { force: true }); }
}
const open = new Map(); // agent id -> review still being made
exports.begin = async (floor, agent, title, cwd) => {
  if (open.has(agent)) return; try { const top = await root(cwd), before = await picture(top); for (const r of open.values()) if (r.top === top) r.shared = true; open.set(agent, { id: crypto.randomUUID(), floor, agent, title, top, before, at: Date.now(), shared: [...open.values()].some(r => r.top === top) }); } catch { } // not a git project: nothing to compare with
};
exports.end = async (agent, keep) => {
  const r = open.get(agent); if (!r) return null; if (!keep) open.delete(agent);
  try {
    const after = await picture(r.top); if (after === r.before) return null; const files = await changed(r.top, r.before, after), l = list(), i = l.findIndex(x => x.id === r.id), v = { ...r, after, files, status: 'open', done: Date.now() };
    if (i >= 0) l[i] = v; else l.unshift(v); if (l.length > 200) l.length = 200; save(); return v;
  } catch { return null; }
};
async function changed(top, a, b) {
  const names = (await git(top, ['diff-tree', '-r', '--no-renames', '--name-status', '-z', a, b])).toString('utf8').split('\0').filter(Boolean), nums = new Map((await git(top, ['diff-tree', '-r', '--no-renames', '--numstat', '-z', a, b])).toString('utf8').split('\0').filter(Boolean).map(l => { const [p, m, ...f] = l.split('\t'); return [f.join('\t'), [+p || 0, +m || 0]]; })), out = [];
  for (let i = 0; i + 1 < names.length; i += 2) { const f = names[i + 1], [add, del] = nums.get(f) || [0, 0]; out.push({ f, s: names[i][0], add, del }); } return out;
}
const pick = id => { const r = list().find(r => r.id === id); if (!r) throw new Error('This review no longer exists.'); return r; };
const brief = r => ({ id: r.id, agent: r.agent, title: r.title, status: r.status, at: r.done, shared: !!r.shared, files: r.files.length, add: r.files.reduce((n, f) => n + f.add, 0), del: r.files.reduce((n, f) => n + f.del, 0), committed: r.committed || '' });
exports.of = floor => list().filter(r => r.floor === floor).slice(0, 12).map(brief);
exports.forAgent = agent => { const r = list().find(r => r.agent === agent); return r ? brief(r) : null; };
exports.waiting = floor => list().filter(r => r.floor === floor && r.status === 'open').length;
exports.since = t => list().filter(r => r.done >= t).map(r => ({ ...brief(r), floor: r.floor }));
exports.show = async id => {
  const r = pick(id), files = []; if (r.demo) return { ...brief(r), list: r.demo };
  for (const f of r.files.slice(0, 80)) { let text = ''; try { text = (await git(r.top, ['diff-tree', '-p', '-r', '--no-renames', '--no-ext-diff', '--no-textconv', r.before, r.after, '--', f.f], { max: 3e6 })).toString('utf8'); const i = text.indexOf('\n@@'); text = i < 0 ? (/Binary files/.test(text) ? 'A file that isn’t text.' : '') : text.slice(i + 1); } catch { text = 'Too large to show here.'; } files.push({ ...f, text: text.length > 60000 ? text.slice(0, 60000) + '\n… shortened' : text }); }
  return { ...brief(r), list: files, more: Math.max(0, r.files.length - 80) };
};
const blob = async (top, tree, f) => { const l = await line(top, ['ls-tree', tree, '--', f]); return l ? l.split(/\s+/)[2] : ''; };
async function swap(r, from, to) { // put files back from one picture to another, if nobody changed them since
  const now = await picture(r.top), stale = []; for (const { f } of r.files) if (await blob(r.top, now, f) !== await blob(r.top, from, f)) stale.push(f);
  if (stale.length) throw new Error(`Changed again since then, so I left everything as it is: ${stale.slice(0, 5).join(', ')}${stale.length > 5 ? ` and ${stale.length - 5} more` : ''}.`);
  const back = [], gone = []; for (const { f } of r.files) (await blob(r.top, to, f) ? back : gone).push(f); const index = temp();
  try { await git(r.top, ['read-tree', to], { index }); if (back.length) await git(r.top, ['checkout-index', '-f', '-z', '--stdin'], { index, input: back.join('\0') + '\0' }); } finally { fs.rmSync(index, { force: true }); }
  for (const f of gone) { const p = path.join(r.top, f); if (path.relative(r.top, p).startsWith('..')) continue; fs.rmSync(p, { force: true }); for (let d = path.dirname(p); d !== r.top && d.length > r.top.length; d = path.dirname(d)) try { fs.rmdirSync(d); } catch { break; } }
}
let queue = Promise.resolve(); const alone = f => queue = queue.catch(() => { }).then(f);
exports.act = (id, what, message) => alone(async () => {
  const r = pick(id); if (r.demo) throw new Error('This is a demo review.'); if ([...open.values()].some(o => o.top === r.top)) throw new Error('An agent is working in this project. Wait until it has finished.');
  if (what === 'keep') r.status = 'kept';
  else if (what === 'undo') { if (r.status === 'undone') throw new Error('Already undone.'); await swap(r, r.after, r.before); r.status = 'undone'; }
  else if (what === 'redo') { if (r.status !== 'undone') throw new Error('Nothing to bring back.'); await swap(r, r.before, r.after); r.status = 'open'; }
  else if (what === 'commit') { // only this review's files, with your message
    if (r.status === 'undone') throw new Error('These changes were undone.'); const m = String(message || '').trim(); if (!m) throw new Error('Write a commit message.'); const names = r.files.map(f => f.f), dirty = new Set((await git(r.top, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all'])).toString('utf8').split('\0').filter(Boolean).map(l => l.slice(3))), todo = names.filter(f => dirty.has(f));
    if (!todo.length) throw new Error('Nothing left to commit: these changes are already committed.'); const z = todo.join('\0') + '\0'; await git(r.top, ['add', '-A', '--pathspec-from-file=-', '--pathspec-file-nul'], { input: z }); const mf = temp(); fs.writeFileSync(mf, m); try { await git(r.top, ['commit', '-F', mf, '--only', '--', ...todo.slice(0, 400)]); } finally { fs.rmSync(mf, { force: true }); } r.status = 'kept'; r.committed = m.split('\n')[0].slice(0, 120);
  } else throw new Error('Unknown action.'); save(); return brief(r);
});
