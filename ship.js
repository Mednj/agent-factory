// Where is the code really? Everything here comes from git, never from what an agent says: files not committed,
// branches that only exist on this computer, branches that wait on GitHub, what is in main, and, when GitHub
// knows about deployments, what is live. Commits, pushes and merges only happen after your click.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawn } = require('child_process'), store = require('./store');
const DAY = 864e5, RECENT = 14 * DAY;
function run(cmd, args, cwd, { ms = 20e3, input, quiet = true } = {}) { // quiet: background checks never open a sign-in window
  return new Promise((ok, no) => {
    const c = spawn(cmd, args, { cwd, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1', GH_PROMPT_DISABLED: '1', ...(quiet ? { GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '', GIT_OPTIONAL_LOCKS: '0' } : {}) } }), out = []; let n = 0, err = '', late = false;
    const t = setTimeout(() => { late = true; c.kill(); }, ms); c.stdout.on('data', d => { n += d.length; if (n > 2e7) c.kill(); else out.push(d); }); c.stderr.on('data', d => { err = (err + d).slice(-1500); }); c.on('error', e => { clearTimeout(t); no(e); }); c.stdin.on('error', () => { });
    c.on('close', code => { clearTimeout(t); const s = Buffer.concat(out).toString('utf8'); if (code === 0) return ok(s); const e = new Error(late ? 'It took too long.' : err.trim() || s.trim().slice(-600) || 'git stopped'); e.code = code; e.out = s; no(e); }); c.stdin.end(input || '');
  });
}
const git = (cwd, args, o) => run('git', ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=off', ...args], cwd, o), line = async (...a) => (await git(...a)).trim(), maybe = (...a) => line(...a).catch(() => '');
const yes = (...a) => git(...a).then(() => true, () => false), inside = (cwd, a, b) => a === b ? Promise.resolve(true) : yes(cwd, ['merge-base', '--is-ancestor', a, b]);
exports.tools = { run, git, line, maybe, yes, inside };
const ignored = () => store.get('ship', { ignored: {} }).ignored, tag = (top, x) => crypto.createHash('sha1').update(top + '\0' + x).digest('hex').slice(0, 20);
/* ---------- looking ---------- */
exports.own = () => ({ dirs: new Set(), branches: new Set() }); // set by the server
const repos = new Map(), ahead = new Map(); // folder -> last look; "base sha" -> what merging it would do
const one = new Map(); // one look at a time per folder
exports.last = dir => repos.get(dir) || null;
exports.look = (dir, o = {}) => { const k = dir + !!o.fetch; if (!one.has(k)) one.set(k, look(dir, o).finally(() => one.delete(k))); return one.get(k); };
async function look(dir, { fetch, own = exports.own(dir) } = {}) { // own: worktrees and branches of agents' own workspaces, which wait at the review desk instead
  const old = repos.get(dir), s = { at: Date.now(), fetched: old?.fetched || 0, offline: old?.offline || '', git: true, dirty: [], branches: [], merged: [], tree: [] }, keep = () => { repos.set(dir, s); return s; };
  s.top = await maybe(dir, ['rev-parse', '--show-toplevel']); if (!s.top) { s.git = false; return keep(); } s.top = path.normalize(s.top);
  const remotes = (await maybe(s.top, ['remote'])).split('\n').filter(Boolean), R = s.remote = remotes.includes('origin') ? 'origin' : remotes[0] || '';
  if (R && fetch && Date.now() - s.fetched > (fetch === 'now' ? 0 : 60e3)) try { await git(s.top, ['fetch', '--quiet', '--prune', '--no-tags', R], { ms: 45e3 }); s.fetched = Date.now(); s.offline = ''; } catch (e) { s.offline = e.message.split('\n').pop().slice(0, 200); }
  s.github = /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(R ? await maybe(s.top, ['remote', 'get-url', R]) : '')?.[1] || '';
  const refs = (await maybe(s.top, ['for-each-ref', '--format=%(refname)%09%(objectname)%09%(committerdate:unix)%09%(symref)%09%(subject)', 'refs/heads', ...(R ? ['refs/remotes/' + R] : [])])).split('\n').filter(Boolean).map(l => { const [ref, sha, at, sym, ...t] = l.split('\t'); return { ref, sha, at: at * 1000, sym, title: t.join(' ').slice(0, 160) }; });
  const local = new Map(), far = new Map(); let head = ''; for (const r of refs) if (r.ref.startsWith('refs/heads/')) local.set(r.ref.slice(11), r); else { const n = r.ref.slice(14 + R.length); if (n === 'HEAD') head = r.sym.slice(14 + R.length); else far.set(n, r); }
  const trees = []; for (const b of (await maybe(s.top, ['worktree', 'list', '--porcelain'])).split(/\n\s*\n/)) { const d = /^worktree (.+)$/m.exec(b)?.[1]; if (d && !/^(bare|prunable)/m.test(b) && fs.existsSync(d)) trees.push({ dir: path.normalize(d), branch: /^branch refs\/heads\/(.+)$/m.exec(b)?.[1] || '' }); }
  s.trees = trees; const here = trees.find(t => t.dir === s.top)?.branch || '';
  s.main = [head, 'main', 'master'].find(n => n && (far.has(n) || local.has(n))) || (local.size === 1 ? [...local.keys()][0] : '') || here; s.base = far.get(s.main)?.sha || (R ? '' : local.get(s.main)?.sha || ''); s.empty = !!R && !s.base;
  for (const t of trees.filter(t => !own.dirs.has(t.dir)).slice(0, 10)) { const o = await git(t.dir, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all']).catch(() => ''), l = o.split('\0').filter(Boolean); if (l.length) s.dirty.push({ dir: t.dir, branch: t.branch, n: l.length, all: l.map(x => x.slice(3)), fresh: l.filter(x => x[0] === '?').map(x => x.slice(3)), sig: tag(t.dir, l.map(x => { let m = 0; try { const q = fs.statSync(path.join(t.dir, x.slice(3))); m = q.mtimeMs + ':' + q.size; } catch { } return x + m; }).join('\0')) }); }
  const names = new Map(local); for (const [n, r] of far) if (!names.has(n) && !/^(dependabot|renovate|snyk|gh-pages|stable$)\b/.test(n)) names.set(n, { ...r, away: true });
  for (const [name, r] of [...names].filter(([n]) => !own.branches.has(n)).sort((a, b) => b[1].at - a[1].at).slice(0, 40)) {
    if (name === s.main && (!R || r.away || (s.base && await inside(s.top, r.sha, s.base)))) continue; const w = s.base ? await gap(s.top, s.base, r.sha) : { n: +await maybe(s.top, ['rev-list', '--count', r.sha]) || 0 }; if (!w.n || w.same) { s.merged.push({ name, sha: r.sha }); continue; } const f = far.get(name);
    s.branches.push({ name, sha: r.sha, at: r.at, title: r.title, n: w.n, conflict: w.conflict || '', main: name === s.main, mixed: name.startsWith('factory/'), away: !!r.away, pushed: r.away || !!f && await inside(s.top, r.sha, f.sha), old: Date.now() - r.at > RECENT });
  }
  const tip = s.base || local.get(s.main)?.sha; // the main line, newest first: each line is a feature that got in, or a direct commit
  if (tip) s.tree = (await maybe(s.top, ['log', '--first-parent', '-20', '--format=%H%x09%ct%x09%P%x09%s', tip])).split('\n').filter(Boolean).map(l => { const [sha, at, up, ...t] = l.split('\t'), title = t.join(' ').slice(0, 160), side = up.split(' ')[1] || ''; return { sha, at: at * 1000, title, side, from: side ? (/^Merge pull request #\d+ from [^/\s]+\/(\S+)/.exec(title) || /^Merge (?:remote-tracking )?branch '([^']+)'/.exec(title) || [])[1] || '' : '', pr: +(/^Merge pull request #(\d+)|\(#(\d+)\)$/.exec(title) || []).slice(1).find(Boolean) || 0 }; });
  const row = async sha => { const i = s.tree.findIndex(c => c.sha === sha); if (i >= 0 || !sha) return i; for (let j = 0; j < s.tree.length; j++) if (!await inside(s.top, sha, s.tree[j].sha)) return j - 1; return s.tree.length - 1; }; // where on the main line something belongs
  for (const b of s.branches) { const k = 'fork' + tip + b.sha; if (!ahead.has(k)) ahead.set(k, tip ? await row(await maybe(s.top, ['merge-base', tip, b.sha])) : -1); b.fork = ahead.get(k); }
  for (const x of [...s.dirty, ...s.branches]) { x.id = x.sig || tag(s.top, x.name + x.sha); x.ignored = !!ignored()[x.id]; x.ask = !x.old && !x.ignored; }
  s.ask = [...s.dirty, ...s.branches].filter(x => x.ask).length; s.live = await live(s, old?.live, !!fetch); s.liveAt = s.live.sha ? await row(s.live.sha) : -1; return keep();
}
async function gap(top, base, sha) { // how many commits are missing from main, and what a merge would do
  const k = base + sha; if (ahead.has(k)) return ahead.get(k); const v = { n: +await maybe(top, ['rev-list', '--count', sha, '^' + base]) || 0 };
  if (v.n) try { const t = (await line(top, ['merge-tree', '--write-tree', '--name-only', '--no-messages', base, sha])).split('\n')[0]; v.tree = t; v.same = t === await line(top, ['rev-parse', base + '^{tree}']); } catch (e) { if (e.code === 1 && e.out) v.conflict = [...new Set(e.out.trim().split('\n').slice(1))].filter(Boolean).slice(0, 5).join(', ') || 'some files'; else v.old = true; } // same: it was already merged as one commit
  if (ahead.size > 2000) ahead.clear(); ahead.set(k, v); return v;
}
let noGh = 0; // the gh command, if it is installed and signed in, knows what GitHub deployed
async function live(s, was, ask) {
  if (!s.github || !s.base) return { known: false }; if (was?.known && was.sha === s.base && was.state === 'success') return was; if (Date.now() - noGh < 36e5) return { known: false }; if (was && Date.now() - was.at < (ask ? 20e3 : 5 * 6e4)) return was;
  const api = async p => JSON.parse(await run('gh', ['api', '--hostname', 'github.com', `repos/${s.github}/${p}`], s.top, { ms: 15e3 }));
  try {
    const l = (await api('deployments?per_page=40')).filter(d => d.production_environment || /\bprod(uction)?\b|^github-pages$/i.test(d.environment)); if (!l.length) return { known: false, at: Date.now() }; let state = '', sha = '', url = '';
    for (const d of l.slice(0, 4)) { const [x] = await api(`deployments/${d.id}/statuses?per_page=1`), st = x?.state || 'pending'; state ||= st; if (['success', 'inactive'].includes(st)) { sha = d.sha; url = /^https:\/\//.test(x?.environment_url || '') ? x.environment_url : ''; break; } } if (state === 'inactive') state = 'success';
    return { known: true, at: Date.now(), state, sha, url, tried: l[0].sha };
  } catch (e) { if (e.code === 'ENOENT' || /auth login|not logged/i.test(e.message)) noGh = Date.now(); return { known: false, at: Date.now() }; }
}
/* ---------- the work of one agent ---------- */
const P = (code, label, text, ask = false, git) => ({ code, label, text, ask, git }), s_ = n => n === 1 ? '' : 's';
exports.place = async (dir, { cwd, files, since, branch }) => {
  const s = repos.get(dir); if (!s) return null; if (!s.git) return files.length ? P('nogit', 'Only on this PC', 'This project doesn’t use git, so the changes only exist in its folder on this computer.') : P('none', 'No code changed', 'I see no changed files.');
  const top = path.normalize(await maybe(cwd && fs.existsSync(cwd) ? cwd : s.top, ['rev-parse', '--show-toplevel']) || s.top), rel = [...new Set(files.map(f => path.relative(top, path.resolve(cwd || top, f)).replace(/\\/g, '/')).filter(f => f && !f.startsWith('..') && !path.isAbsolute(f)))].slice(0, 60), low = process.platform === 'win32' ? x => x.toLowerCase() : x => x, F = new Set(rel.map(low)), spec = rel.length ? ['--', ...rel] : [], after = '--since=' + Math.floor(since / 1000);
  const M = s.main || 'main', d = s.dirty.find(d => d.dir === top), left = d ? d.all.filter(f => F.has(low(f))) : []; if (left.length) return P('dirty', 'Not committed', `${left.length} changed file${s_(left.length)} on this computer ${left.length === 1 ? 'is' : 'are'} not committed, pushed or in ${M}.`, true, d.id);
  const mine = [...s.branches].sort((a, b) => (b.name === branch) - (a.name === branch)); for (const b of mine) { if (!rel.length && b.name !== branch) continue; if (!await maybe(s.top, ['log', '-1', '--format=%H', after, b.sha, ...(s.base ? ['^' + s.base] : []), ...spec])) continue; return where(s, b); }
  if (!rel.length) return P('none', 'No code changed', 'I see no changed files.');
  const tip = s.base, c = tip && await maybe(s.top, ['log', '-1', '--format=%H', after, tip, ...spec]); if (!c) return P('lost', 'Not in git', `The files it changed are in no recent commit. Git may ignore them, or the changes were undone.`);
  if (!s.remote) return P('main', `In ${M}, only on this PC`, `Committed to ${M}, but this project has no GitHub address, so nothing leaves this computer.`);
  if (!s.live.known) return P('main', `In ${M}`, `Pushed and in ${M}. I can’t check whether it is live.`);
  if (s.live.sha && await inside(s.top, c, s.live.sha)) return P('live', 'Done, live', 'In ' + M + ', and GitHub reports it is deployed to production.');
  return ['failure', 'error'].includes(s.live.state) ? P('failed', 'Deployment failed', `It is in ${M}, but the last deployment to production failed.`, true) : P('main', `In ${M}, not live yet`, `It is in ${M}. The deployment to production has not finished.`);
};
const where = (s, b) => b.main ? P('local', 'Not pushed', `Committed to ${b.name} on this computer, but not pushed.`, true, b.id) : b.pushed ? P('pushed', 'Not in ' + s.main, `Pushed on the branch ${b.name}, but not in ${s.main}, so it is not in production.`, true, b.id) : P('local', 'Not pushed', `Committed on the branch ${b.name}, only on this computer. It is not pushed and not in ${s.main}.`, true, b.id);
/* ---------- your clicks ---------- */
let queue = Promise.resolve(); const alone = f => queue = queue.catch(() => { }).then(f), CLICK = { ms: 170e3, quiet: false };
const plainly = exports.plainly = (e, s) => /protected branch|GH006|GH013|rule violations/i.test(e.message) ? new Error(`GitHub doesn’t allow direct pushes to ${s.main}. Push the branch, then open a pull request.`) : /non-fast-forward|fetch first|stale info/i.test(e.message) ? new Error('GitHub has newer commits. Press Check again, then retry.') : /could not read Username|Authentication failed|Permission denied|terminal prompts disabled|403/i.test(e.message) ? new Error('GitHub refused the sign-in on this computer. Push once from a terminal to sign in, then try again.') : e;
const SECRET = exports.secret = f => /(^|\/)(\.env(\.[\w-]+)*|id_(rsa|ed25519|ecdsa)|[^/]*\.(pem|p12|pfx|key)|credentials(\.json)?|\.npmrc|\.netrc)$/i.test(f) && !/\.(example|sample|template|dist)$/i.test(f);
exports.act = (dir, what, { id, message } = {}) => alone(async () => { // id names exactly what you saw; if it changed since, nothing happens
  let s = await look(dir, { fetch: what === 'commit' || what === 'ignore' ? false : 'now' }); if (!s.git) throw new Error('This project doesn’t use git.'); const x = [...s.dirty, ...s.branches].find(x => x.id === id); if (!x) throw new Error('This changed since you looked. Check it again.'); let note = '';
  if (what === 'ignore') { ignored()[id] = Date.now(); store.save('ship'); }
  else if (what === 'commit') {
    if (!x.sig) throw new Error('This is already committed.'); if (!x.branch) throw new Error('This folder isn’t on a branch, so a commit could get lost. Ask an agent to put it on a branch first.'); const m = String(message || '').trim().slice(0, 2000); if (!m) throw new Error('Write a commit message.');
    const bad = x.fresh.filter(SECRET); if (bad.length) throw new Error(`These files may hold passwords or keys: ${bad.slice(0, 4).join(', ')}. Add them to .gitignore first, or commit the other files from the review desk.`);
    await git(x.dir, ['add', '-A'], CLICK); await git(x.dir, ['commit', '-q', '-F', '-'], { ...CLICK, input: m }); note = `Committed on ${x.branch}.`;
  } else if (what === 'push') {
    if (x.sig || x.main) throw new Error('Choose a branch.'); if (!s.remote) throw new Error('This project has no GitHub address yet.'); try { await git(s.top, ['push', '-u', s.remote, `refs/heads/${x.name}:refs/heads/${x.name}`], CLICK); } catch (e) { throw plainly(e, s); } note = `Pushed ${x.name}. It is not in ${s.main} yet.`;
  } else if (what === 'merge') {
    if (x.sig) throw new Error('Commit these files first.'); if (x.mixed) throw new Error('This branch also holds your unfinished files from when the job started, so merging it could publish those.'); if (s.offline) throw new Error('I can’t reach GitHub, so I left everything as it is: ' + s.offline); let to = x.sha;
    if (s.base && !await inside(s.top, s.base, x.sha)) { const w = await gap(s.top, s.base, x.sha); if (w.conflict) throw new Error(`This conflicts with ${s.main} in ${w.conflict}. Ask an agent to fix it first.`); if (!w.tree) throw new Error('Merging from here needs Git 2.38 or newer. Update Git, then try again.'); to = await line(s.top, ['commit-tree', w.tree, '-p', s.base, '-p', x.sha, '-m', x.main ? `Merge ${s.remote}/${s.main}` : `Merge branch '${x.name}'`]); }
    if (s.remote) try { await git(s.top, ['push', s.remote, `${to}:refs/heads/${s.main}`], CLICK); } catch (e) { throw plainly(e, s); }
    const mine = await maybe(s.top, ['rev-parse', '--verify', '--quiet', 'refs/heads/' + s.main]), at = s.trees.find(t => t.branch === s.main); let ok = true; // bring the main on this computer along, without touching unsaved work
    if (mine && mine !== to) ok = await inside(s.top, mine, to) && (at ? await yes(at.dir, ['merge', '--ff-only', '-q', to], CLICK) : await yes(s.top, ['update-ref', 'refs/heads/' + s.main, to, mine]));
    if (!ok && !s.remote) throw new Error(`Your folder has unsaved changes on ${s.main} that are in the way. Commit them first.`); note = s.remote ? `In ${s.main} on GitHub.` + (ok ? '' : ` The ${s.main} on this computer is older: pull it when your changes there are committed.`) : `In ${s.main} on this computer.`;
  } else throw new Error('Unknown action.');
  s = await look(dir, { fetch: ['push', 'merge'].includes(what) ? 'now' : false }); return { note };
});
exports.view = s => s && ({ at: s.at, git: s.git, main: s.main, remote: !!s.remote, github: s.github || '', fetched: s.fetched, offline: s.offline, empty: s.empty, live: s.live, ask: s.ask || 0, dirty: s.dirty.map(d => ({ id: d.id, branch: d.branch, n: d.n, files: d.all.slice(0, 30), ask: d.ask, ignored: d.ignored, folder: d.dir === s.top ? '' : d.dir })), merged: s.merged.map(b => b.name).filter(n => n !== s.main).slice(0, 20), tree: s.tree.map(({ sha, side, ...c }, i) => ({ ...c, id: sha.slice(0, 7), merge: !!side, live: s.liveAt >= 0 && i >= s.liveAt })), branches: s.branches.map(({ fork, id, name, at, title, n, conflict, main, mixed, away, pushed, old, ask, ignored }) => ({ fork, id, name, at, title, n, conflict, main, mixed, away, pushed, old, ask, ignored })) });
