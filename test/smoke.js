// Checks that the factory still starts and serves the game. Runs in CI on every push, and locally with `npm test`.
// It never touches your real Claude folders: it uses the demo, which writes fake sessions to a temp folder.
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), net = require('net'), zlib = require('zlib');
const { spawn, execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
let failed = 0;
const ok = (good, what) => { console.log(`${good ? 'ok  ' : 'FAIL'} ${what}`); if (!good) failed++; };

// 1. Every script parses.
const scripts = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', '.git'].includes(e.name)) continue;
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f); else if (e.name.endsWith('.js')) scripts.push(f);
  }
})(ROOT);
for (const f of scripts) {
  let good = true; try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { good = false; console.error(String(e.stderr)); }
  ok(good, 'syntax ' + path.relative(ROOT, f));
}

// 2. The manifests are valid JSON.
for (const f of ['package.json', 'extension/manifest.json']) {
  let good = true; try { JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { good = false; }
  ok(good, 'json ' + f);
}

// 3. agent-factory.mcpb holds the same files as extension/ (it is a zip of that folder).
function unzip(buf) {
  const files = {}; let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip');
  let p = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n--;) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), note = buf.readUInt16LE(p + 32), at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen); p += 46 + nameLen + extra + note;
    if (name.endsWith('/')) continue;
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), data = buf.subarray(start, start + size);
    files[name] = method === 8 ? zlib.inflateRawSync(data) : data;
  }
  return files;
}
try {
  const packed = unzip(fs.readFileSync(path.join(ROOT, 'agent-factory.mcpb'))), ext = path.join(ROOT, 'extension'), local = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else local.push(path.relative(ext, f).split(path.sep).join('/')); } })(ext);
  const norm = b => b.toString('latin1').replace(/\r\n/g, '\n'); // git may change line endings on checkout
  const stale = local.filter(n => !packed[n] || norm(packed[n]) !== norm(fs.readFileSync(path.join(ext, n)))).concat(Object.keys(packed).filter(n => !local.includes(n)));
  ok(!stale.length, 'agent-factory.mcpb matches extension/' + (stale.length ? ` (differs: ${stale.join(', ')}). Zip extension/ again into agent-factory.mcpb` : ''));
} catch (e) { ok(false, 'agent-factory.mcpb can be read: ' + e.message); }

// 4. The demo starts and serves the page, its files, and live state.
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const get = (port, p, firstChunk) => new Promise((resolve, reject) => {
  const req = http.get({ host: '127.0.0.1', port, path: p, headers: { host: `localhost:${port}` } }, res => {
    let body = '';
    res.on('data', c => { body += c; if (firstChunk && body.includes('\n\n')) { req.destroy(); resolve({ status: res.statusCode, body }); } });
    res.on('end', () => resolve({ status: res.statusCode, body }));
  });
  req.on('error', e => firstChunk && e.code === 'ECONNRESET' ? null : reject(e));
  req.setTimeout(15e3, () => { req.destroy(); reject(new Error('timed out')); });
});
// 5. Full access: a request from the hook waits for you until you give access, then is approved in your name.
// A real factory runs on temp folders with one fake session, so nothing of yours is read or changed.
async function fullAccess() {
  const os = require('os'), crypto = require('crypto'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-access-')), port = await freePort(), KEY = 'k'.repeat(48), id = crypto.randomUUID();
  const proj = path.join(tmp, 'proj'), sessions = path.join(tmp, 'claude', 'projects', 'proj'); fs.mkdirSync(proj); fs.mkdirSync(sessions, { recursive: true });
  fs.writeFileSync(path.join(sessions, id + '.jsonl'), JSON.stringify({ type: 'user', cwd: proj, sessionId: id, timestamp: new Date().toISOString(), message: { role: 'user', content: 'hello' } }) + '\n');
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--port', String(port), '--dir', path.join(tmp, 'claude')], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, AGENT_FACTORY_HOME: path.join(tmp, 'home'), FACTORY_KEY: KEY } });
  let log = ''; child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  const post = (p, body, headers, wait = 3000) => new Promise(resolve => {
    const s = JSON.stringify(body), q = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(s), ...headers } }, res => { let d = ''; res.on('data', c => d += c).on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve(d); } }); });
    q.on('error', () => resolve('error')); q.setTimeout(wait, () => { q.destroy(); resolve('waiting'); }); q.end(s);
  });
  const hook = (tool, input = {}, wait) => post('/hook', { session_id: id, tool_name: tool, tool_input: input }, { 'X-Factory-Hook': '1' }, wait);
  const act = (what, body) => post('/act/' + what, body, { 'X-Factory-Key': KEY, Origin: `http://localhost:${port}`, Host: `localhost:${port}` });
  try {
    const t0 = Date.now(); while (!log.includes('Agent Factory is open')) { if (Date.now() - t0 > 20e3 || child.exitCode != null) throw new Error('the server did not start'); await new Promise(r => setTimeout(r, 200)); }
    ok(await hook('Bash', { command: 'echo 1' }, 1500) === 'waiting', 'access: without it, a command waits for you');
    const held = hook('Bash', { command: 'echo 2' }, 8000); await new Promise(r => setTimeout(r, 500));
    ok(JSON.stringify(await act('access', { scope: 'agent', key: id, on: true })) === '{}', 'access: give it to one agent');
    ok((await held)?.behavior === 'allow', 'access: the request already waiting is approved');
    ok((await hook('PowerShell', { command: 'Remove-Item x' }))?.behavior === 'allow', 'access: a new request is approved at once');
    const q = await hook('AskUserQuestion', { questions: [] }); ok(q?.behavior === 'deny' && /full access/.test(q.message), 'access: questions are answered for you');
    ok(await hook('ExitPlanMode', { plan: 'x' }, 1500) === 'waiting', 'access: a plan from plan mode still waits for you');
    const l = JSON.parse(fs.readFileSync(path.join(tmp, 'home', 'access-log.json'), 'utf8')); ok(l.length >= 3 && l.every(e => e.agent === id && e.why === 'agent'), 'access: every approval is logged');
    await act('access', { scope: 'agent', key: id, on: false }); ok(await hook('Bash', { command: 'echo 3' }, 1500) === 'waiting', 'access: taken back, commands wait again');
    const floor = Buffer.from(process.platform === 'win32' ? proj.toLowerCase() : proj).toString('base64url');
    await act('access', { scope: 'floor', key: floor, on: true, how: 'hour' }); ok((await hook('Bash', { command: 'echo 4' }))?.behavior === 'allow', 'access: given to the floor, its agents are approved');
    await act('access', { scope: 'all', on: false }); await act('access', { scope: 'all', on: true, how: 'night' }); ok((await hook('Bash', { command: 'echo 5' }))?.behavior === 'allow', 'access: the red button approves everyone');
    // the rules' hook: agents not started here get no opinion; without the factory, every step is stopped
    ok(JSON.stringify(await post('/guard', { session_id: id, tool_name: 'Bash', tool_input: { command: 'git push' } }, { 'X-Factory-Hook': '1' })) === '{}', 'rules: an agent started outside the factory isn’t checked');
    const guard = (env, input) => execFileSync(process.execPath, [path.join(ROOT, 'connect', 'guard.js')], { input: JSON.stringify(input), env: { ...process.env, AGENT_FACTORY_PORT: '', ...env } }).toString();
    ok(/"permissionDecision":"deny"/.test(guard({}, { session_id: id, tool_name: 'Read', tool_input: {} })), 'rules: without the factory, the hook stops the step');
    ok(guard({ AGENT_FACTORY_PORT: String(port) }, { session_id: id, tool_name: 'Read', tool_input: {} }) === '', 'rules: the hook passes on the factory’s answer');
    const pol = JSON.parse((await get(port, '/policy')).body); ok(pol.rules?.length === 8 && pol.rules.find(r => r.id === 'secrets')?.hard === true, 'rules: GET /policy lists them');
    ok(JSON.stringify(await act('rule', { id: 'push', do: 'deny' })) === '{}' && !!(await act('rule', { id: 'push', do: 'sometimes' }))?.error && JSON.stringify(await act('rules_reset', {})) === '{}', 'rules: changed from the page, a bad answer refused');
    const many = await act('task_many', { floor, mode: 'acceptEdits', goal: 'Docs', tasks: [{ text: 'outline', done: '- has headings' }, { text: 'write it', after: 0, kind: 'chore' }] });
    ok(many.n?.join() === '1,2', 'server: a plan from the manager goes on the board in one step');
    ok(!!(await act('task_many', { floor, mode: 'plan', tasks: [{ text: 'x' }] }))?.error, 'server: a plan in plan mode is refused');
  } catch (e) { ok(false, 'access: ' + e.message); console.error(log); }
  finally { child.kill(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } }
}

// 6. The task board: priorities, tasks that wait for others, sending work back to the same agent, and the workload numbers.
// It runs team.js on a temp folder with a fake launcher, so no agent starts and nothing of yours is read.
async function board() {
  const os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-board-')), store = require(path.join(ROOT, 'store')), team = require(path.join(ROOT, 'team'));
  const runs = []; store.init(tmp);
  team.init({ launch: async o => { runs.push(o); return o.id || 'agent-' + runs.length; }, busy: () => false, limit: () => null, notice: () => { }, name: () => 'proj', tokens: () => 0, boostOf: () => null });
  const F = 'floor', add = (text, o = {}) => team.add(F, text, { mode: 'acceptEdits', ...o }).id, list = () => team.board(F).tasks, byId = id => list().find(t => t.id === id), finish = (i, r) => runs[i].done({ ok: true, text: 'did it', ...r });
  try {
    const a = add('low one', { prio: 'low' }), b = add('normal one'), c = add('urgent bug', { prio: 'urgent', kind: 'bug' }), d = add('after the normal one', { after: b, prio: 'urgent' });
    ok(list().filter(t => t.status === 'todo').map(t => t.id).join() === [c, d, b, a].join(), 'board: to do is sorted by priority, then by order');
    ok(byId(c).n === 3 && byId(c).kind === 'bug', 'board: tasks get a number and a type');
    ok(team.board(F).next === c && byId(d).waits?.n === 2, 'board: a task waiting for another is skipped for next up');
    let e = ''; try { team.edit(b, { after: d }); } catch (x) { e = x.message; } ok(/forever/.test(e), 'board: two tasks can’t wait for each other');
    e = ''; try { await team.start(d); } catch (x) { e = x.message; } ok(/waits for #2/.test(e), 'board: a waiting task can’t start');
    e = ''; try { team.add(F, 'x', { mode: 'acceptEdits', prio: 'whenever' }); } catch (x) { e = x.message; } ok(/choice/.test(e), 'board: an unknown priority is refused');
    await team.start(b); finish(0); ok(byId(b).status === 'check' && byId(b).delivered, 'board: a finished task waits for your check');
    team.back(b, 'the button is still blue'); ok(byId(b).status === 'todo' && list()[0].id === b, 'board: sent back, it goes to the top of to do');
    await team.start(b); ok(runs[1].id === 'agent-1','board: sent back, the same agent continues'); ok(/the button is still blue/.test(runs[1].text) && !runs[1].files.length, 'board: the agent gets your feedback');
    finish(1); team.done(b); ok(byId(b).status === 'done' && byId(b).rounds === 1, 'board: accepted after one round');
    ok(!byId(d).waits && team.board(F).next === c, 'board: once done, the waiting task is free');
    team.edit(a, { prio: 'urgent', text: 'low one, now urgent' }); ok(byId(a).prio === 'urgent' && byId(a).log.some(l => l.what === 'edited'), 'board: a change is kept in the history');
    const s = team.board(F).stats; ok(s.todo === 3 && s.urgent === 3 && s.week[6].n === 1 && s.first === 0 && s.check === 0, 'board: workload numbers');
    // goals and "done when" checks
    const g = add('show reviews', { goal: '  Customer   reviews ', done: '- page loads\n- a test covers it', prio: 'low' }); ok(byId(g).goal === 'Customer reviews', 'board: a goal is kept, tidied');
    const gs = () => team.board(F).stats.goals.find(x => x.name === 'Customer reviews'); ok(gs()?.total === 1 && gs().done === 0, 'board: the goal shows its progress');
    team.remove(a); team.remove(d); team.remove(c); await team.start(g); ok(/done only when all of this is true:\n- page loads\n- a test covers it/.test(runs[2].text) && /one by one/.test(runs[2].text), 'board: the agent gets the checks and must report on each');
    finish(2); team.back(g, 'no test'); await team.start(g); ok(/no test/.test(runs[3].text) && /page loads/.test(runs[3].text), 'board: sent back, the agent is reminded of the checks');
    finish(3); team.done(g); ok(gs()?.done === 1, 'board: a done task moves its goal forward');
    // a whole plan at once
    const before = list().length; let m = '';
    try { team.addMany(F, { mode: 'acceptEdits', goal: 'x', tasks: [{ text: 'one' }, { text: 'two', after: 1 }] }); } catch (x) { m = x.message; } ok(/above it/.test(m) && list().length === before, 'board: a plan can only wait upward, and a bad plan adds nothing');
    m = ''; try { team.addMany(F, { mode: 'acceptEdits', tasks: [{ text: 'one', prio: 'asap' }] }); } catch (x) { m = x.message; } ok(/choice/.test(m) && list().length === before, 'board: a plan with an unknown priority adds nothing');
    const r = team.addMany(F, { mode: 'acceptEdits', goal: 'Search', tasks: [{ text: 'index', kind: 'chore', done: '- fast' }, { text: 'api', after: 0 }, { text: 'page', after: 1, prio: 'high' }] });
    ok(r.ids.length === 3 && byId(r.ids[1]).after === r.ids[0] && byId(r.ids[2]).waits?.n === r.n[1] && byId(r.ids[0]).goal === 'Search' && byId(r.ids[0]).done === '- fast', 'board: a plan lands in order, each step waiting for the one before');
    ok(team.board(F).next === r.ids[0], 'board: only the first step of a plan can start');
    // the manager's plan, from whatever the model wrote
    const manager = require(path.join(ROOT, 'manager'));
    const p = manager.parsePlan('Here is the plan:\n```json\n{"goal":"Reviews","tasks":[{"text":"db","kind":"feature","prio":"high","done":["a","b"],"after":-1},{"text":"api","kind":"magic","prio":"now","done":"1. x\\n2. y","after":5},{"text":"  ","after":0},{"text":"ui","after":1}]}\n```');
    ok(p.goal === 'Reviews' && p.tasks.length === 3 && p.tasks[1].kind === 'feature' && p.tasks[1].prio === 'normal' && p.tasks[1].after === -1 && p.tasks[2].after === 1, 'plan: kinds, priorities and waits are cleaned');
    ok(p.tasks[0].done === '- a\n- b' && p.tasks[1].done === '- x\n- y', 'plan: checks become one list');
    m = ''; try { manager.parsePlan('Sorry, I cannot help.'); } catch (x) { m = x.message; } ok(/unreadable/.test(m), 'plan: an answer without JSON is refused');
    m = ''; try { manager.parsePlan('{"goal":"x","tasks":[]}'); } catch (x) { m = x.message; } ok(/no tasks/.test(m), 'plan: a plan without tasks is refused');
    ok(manager.parsePlan('{"tasks":[{"text":"a"}]}', 'my  goal').goal === 'my goal', 'plan: without a name, the goal you wrote names it');
  } catch (x) { ok(false, 'board: ' + x.stack); }
  finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } }
}

// 7. Own workspaces: a job's git worktree, brought into the project folder with your own changes kept, or thrown away.
// It runs on a temp git repository, so no agent starts and nothing of yours is read.
async function workspaces() {
  const os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-space-')), store = require(path.join(ROOT, 'store')), review = require(path.join(ROOT, 'review')), ws = require(path.join(ROOT, 'workspace'));
  const proj = path.join(tmp, 'proj'), sh = (...a) => execFileSync('git', a, { cwd: proj, stdio: 'pipe' }).toString().trim(), put = (dir, f, s) => fs.writeFileSync(path.join(dir, f), s), read = (dir, f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
  const fails = async p => { try { await p; return ''; } catch (e) { return e.message; } };
  try {
    fs.mkdirSync(proj); sh('init', '-q'); sh('config', 'user.name', 't'); sh('config', 'user.email', 't@t'); sh('config', 'core.autocrlf', 'false');
    put(proj, 'a.txt', '1\n2\n3\n4\n5\n6\n7\n8\n'); put(proj, 'b.txt', 'b\n'); put(proj, '.gitignore', 'secret\n'); put(proj, 'secret', 'x'); sh('add', '-A'); sh('commit', '-qm', 'one');
    put(proj, 'b.txt', 'b, not committed yet\n'); const staged = sh('status', '--porcelain');
    store.init(path.join(tmp, 'home')); ws.init(path.join(tmp, 'home')); ws.set('F', true); ok(ws.on('F'), 'workspace: a floor can give each job its own');
    const A = 'aaaaaaaa-1111-4111-8111-111111111111', B = 'bbbbbbbb-2222-4222-8222-222222222222', wa = await ws.create('F', A, 'job a', proj), wb = await ws.create('F', B, 'job b', proj);
    ok(wa.path !== wb.path && fs.existsSync(path.join(wa.path, 'a.txt')) && !fs.existsSync(path.join(wa.path, 'secret')), 'workspace: each job gets its own worktree, ignored files left out');
    ok(read(wa.path, 'b.txt') === 'b, not committed yet\n', 'workspace: it starts from your files as they are, uncommitted changes included');
    ok(sh('status', '--porcelain') === staged && sh('rev-parse', '--abbrev-ref', 'HEAD') !== wa.branch && sh('branch', '--list', wa.branch).includes(wa.branch), 'workspace: your branch and files are untouched, only a new branch is added');
    await review.begin('F', A, 'job a', wa.path, wa.branch); put(wa.path, 'a.txt', '1\nAGENT\n3\n4\n5\n6\n7\n8\n'); put(wa.path, 'new.txt', 'new\n'); const rv = await review.end(A);
    ok(rv?.space === wa.branch && rv.files.length === 2 && read(proj, 'a.txt').startsWith('1\n2\n'), 'workspace: the agent’s work is reviewed in its workspace, your folder doesn’t change');
    put(wb.path, 'a.txt', '1\nOTHER\n3\n4\n5\n6\n7\n8\n'); ok(read(wa.path, 'a.txt').includes('AGENT'), 'workspace: two agents edit the same file without touching each other');
    put(proj, 'a.txt', '1\n2\n3\n4\n5\n6\n7\nMINE\n'); // you change other lines of the same file meanwhile
    const l = await ws.list('F'); ok(l.length === 2 && l.find(w => w.agent === A)?.files === 2, 'workspace: the desk lists them with what is new');
    const got = await ws.bring(A); ok(got.files === 2 && got.merged === 1 && read(proj, 'a.txt') === '1\nAGENT\n3\n4\n5\n6\n7\nMINE\n' && read(proj, 'new.txt') === 'new\n', 'workspace: brought in, merged with your own change to the same file');
    ok(!!got.review && review.of('F').some(r => r.id === got.review && r.files === 2), 'workspace: what was brought in waits at the review desk');
    ok(/Nothing new/.test(await fails(ws.bring(A))), 'workspace: bringing in twice brings nothing');
    const clash = await fails(ws.bring(B)); ok(/same lines/.test(clash) && read(proj, 'a.txt').includes('AGENT') && !read(proj, 'a.txt').includes('OTHER'), 'workspace: a clash writes nothing and says why');
    put(wa.path, 'a.txt', '1\nAGENT\n3\nMORE\n5\n6\n7\n8\n'); const again = await ws.bring(A); ok(again.files === 1 && read(proj, 'a.txt') === '1\nAGENT\n3\nMORE\n5\n6\n7\nMINE\n', 'workspace: later work is brought in on top of the last time');
    sh('-C', wb.path, 'commit', '-qam', 'agent b'); const k = await ws.close(B); const k2 = await ws.close(A);
    ok(!fs.existsSync(wa.path) && !fs.existsSync(wb.path) && !ws.of(A) && ws.closed(A), 'workspace: thrown away, its folder is gone');
    ok(!sh('branch', '--list', wa.branch) && k2.kept === '' && k.kept === wb.branch && !!sh('branch', '--list', wb.branch), 'workspace: its branch goes too, unless the agent committed on it');
    ok(read(proj, 'a.txt').includes('MORE'), 'workspace: throwing away never touches your folder');
    const plain = path.join(tmp, 'plain'); fs.mkdirSync(plain); ok(/git project/.test(await fails(ws.create('F', 'cccccccc-3333-4333-8333-333333333333', 'x', plain))), 'workspace: a folder without git can’t have one');
  } catch (x) { ok(false, 'workspace: ' + x.stack); }
  finally { try { execFileSync('git', ['worktree', 'prune'], { cwd: proj, stdio: 'ignore' }); } catch { } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } }
}

// 8. The rules: what each step is, what the rules answer with and without full access, and the Docker sandbox's command.
// Pure functions on a temp folder: no agent and no Docker needed.
async function rules() {
  const os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'af-rules-')), store = require(path.join(ROOT, 'store')), P = require(path.join(ROOT, 'policy')), SB = require(path.join(ROOT, 'sandbox'));
  const home = path.join(tmp, 'home'), proj = path.join(tmp, 'proj'), ws = path.join(home, 'worktrees', 'ab', 'x'); store.init(home); P.init(home);
  const kind = (tool, input, cwd = proj) => P.kind(tool, input, { roots: [cwd], cwd }), sh = c => kind('Bash', { command: c });
  const said = (tool, input, o = {}) => P.decide({ tool, input, roots: [proj], cwd: proj, mode: 'acceptEdits', ...o }).decision;
  try {
    ok(kind('Read', { file_path: 'src/a.js' }) === 'read' && kind('Edit', { file_path: path.join(proj, 'a.js') }) === 'edit', 'rules: reading and editing in the workspace');
    ok(kind('Write', { file_path: path.join(tmp, 'elsewhere.txt') }) === 'outside' && kind('Write', { file_path: '.claude/settings.json' }) === 'outside', 'rules: writing outside the workspace, or Claude’s own settings, counts as outside');
    ok(kind('Read', { file_path: '.env' }) === 'secrets' && kind('Read', { file_path: '.env.example' }) === 'read' && kind('Glob', { pattern: '**/id_rsa' }) === 'secrets' && kind('Read', { file_path: path.join(home, 'key') }) === 'secrets', 'rules: credentials and the factory’s own key are secrets, examples aren’t');
    ok(kind('Edit', { file_path: path.join(ws, 'a.js') }, ws) === 'edit', 'rules: an agent’s own workspace in the factory folder is not a secret');
    ok(['npm test', 'cd app && pytest -q', 'node test/smoke.js', 'go test ./...', 'npm test 2>&1'].every(c => sh(c) === 'test'), 'rules: unit tests are recognised');
    ok(sh('npm test && rm -rf /') === '' && sh('npm test > out.txt') === '' && sh('npm test $(whoami)') === '', 'rules: a test line that does more is not a test');
    ok(['npm install left-pad', 'pip install x', 'yarn', 'python -m pip install x', 'cargo add serde'].every(c => sh(c) === 'install'), 'rules: installs are recognised');
    ok(sh('git push origin main') === 'push' && sh('git -C . push') === 'push' && sh('gh pr create --fill') === 'push' && sh('git commit -m "push it"') === '', 'rules: pushes are recognised, a commit message saying push isn’t one');
    ok(['npm publish', 'vercel --prod', 'npm run deploy', 'terraform apply', 'docker push me/x'].every(c => sh(c) === 'deploy'), 'rules: deploys are recognised');
    ok(sh('npm test && git push') === 'push' && sh('cat .env') === 'secrets' && sh('echo $GITHUB_TOKEN') === 'secrets' && sh('ls -la') === '', 'rules: the strictest step of a line decides');
    ok(said('Read', { file_path: 'a.js' }) === 'allow' && said('Edit', { file_path: 'a.js' }) === 'allow' && said('Bash', { command: 'npm test' }) === 'allow', 'rules: suggested defaults allow reading, editing the workspace and tests');
    ok(said('Bash', { command: 'npm i x' }) === 'ask' && said('Bash', { command: 'git push' }) === 'ask' && said('Bash', { command: 'npm publish' }) === 'ask', 'rules: installs, pushes and deploys ask you');
    ok(said('Read', { file_path: '.env' }) === 'deny' && said('Write', { file_path: path.join(tmp, 'x') }) === 'deny', 'rules: credentials and changes outside the workspace are denied');
    ok(said('Bash', { command: 'git push' }, { full: true }) === 'allow' && said('Write', { file_path: path.join(tmp, 'x') }, { full: true }) === 'allow', 'rules: full access skips the rules');
    ok(said('Read', { file_path: '.env' }, { full: true }) === 'deny', 'rules: credentials stay denied even with full access');
    ok(said('Edit', { file_path: 'a.js' }, { mode: 'default' }) === '' && said('Edit', { file_path: 'a.js' }, { mode: 'plan' }) === '' && said('Read', { file_path: 'a.js' }, { mode: 'plan' }) === 'allow', 'rules: “Ask me first” and “Plan first” still ask for edits');
    P.set('push', { do: 'deny' }); P.set('secrets', { hard: false }); ok(said('Bash', { command: 'git push' }) === 'deny' && said('Read', { file_path: '.env' }, { full: true }) === 'allow', 'rules: you can change a rule and what full access skips');
    P.set('install', { hard: true }); ok(P.decide({ tool: 'Bash', input: { command: 'npm i' }, roots: [proj], cwd: proj, full: true, mode: 'auto' }).hard === true && said('Bash', { command: 'npm i' }, { full: true }) === 'ask', 'rules: a rule kept with full access still asks');
    let e = ''; try { P.set('push', { do: 'maybe' }); } catch (x) { e = x.message; } ok(/Choose/.test(e), 'rules: an unknown answer is refused');
    P.reset(); ok(P.rules().every(r => r.do === r.def && r.hard === r.defHard), 'rules: back to the suggested rules');
    const w = SB.wrap("echo 'hi' && npm test", { root: proj, cwd: path.join(proj, 'sub'), image: 'node:22', session: 's1' });
    ok(/^MSYS_NO_PATHCONV=1 'docker' 'run' '--rm'/.test(w) && w.includes("'--network' 'none'") && w.includes("'-w' '/work/sub'") && w.includes(`target=/work'`) && w.endsWith(`'sh' '-c' 'echo '\\''hi'\\'' && npm test'`), 'sandbox: a command goes into a container with only the workspace, no network, quoted safely');
    ok(SB.wrap('ls', { root: proj, cwd: tmp, network: true }).includes("'-w' '/work' ") && SB.wrap('ls', { root: proj, network: true }).includes("'--network' 'bridge'"), 'sandbox: outside the workspace it starts at its top; internet only when allowed');
  } catch (x) { ok(false, 'rules: ' + x.stack); }
  finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } }
}

(async () => {
  await board();
  await workspaces();
  await rules();
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--demo', '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  try {
    const t0 = Date.now(); while (!log.includes('Agent Factory is open')) { if (Date.now() - t0 > 20e3 || child.exitCode != null) throw new Error('the server did not start'); await new Promise(r => setTimeout(r, 200)); }
    ok(true, 'demo server starts');
    const page = await get(port, '/'); ok(page.status === 200 && page.body.includes('<canvas id="game"'), 'GET / serves the game');
    for (const asset of [...page.body.matchAll(/(?:src|href)="([^":]+\.(?:js|css))"/g)].map(m => m[1])) {
      const r = await get(port, '/' + asset); ok(r.status === 200, 'GET /' + asset);
    }
    const ev = await get(port, '/events', true), state = JSON.parse(ev.body.replace(/^data: /, '').split('\n\n')[0]);
    ok(ev.status === 200 && state.demo === true && state.projects.length > 0, `GET /events sends state (${state.projects?.length} demo floors)`);
    ok((await get(port, '/nights')).status === 200, 'GET /nights');
    ok((await get(port, '/attach.js')).status === 200 && (await get(port, '/picture?id=../../server.js')).status === 404, 'attachments: the rules are served, and only attached pictures can be shown');
    ok((await get(port, '/trophies')).status === 200, 'GET /trophies');
  } catch (e) { ok(false, 'demo server: ' + e.message); console.error(log); }
  finally { child.kill(); }
  await fullAccess();
  console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed.');
  process.exit(failed ? 1 : 0);
})();
