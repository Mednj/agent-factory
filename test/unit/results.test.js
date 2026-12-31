// When you ask for a document, the job ends with that file in your real project folder, and nothing talks about deploying.
// First results.js alone, then the whole way through the real server, with a stand-in for Claude Code: a file attached to
// the very first message reaches the agent that does the work, and the finished PDF comes back.
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process'), { pathToFileURL } = require('url');
const store = require('../../store'), results = require('../../results'), goals = require('../../goals'), ROOT = path.join(__dirname, '..', '..');
const T = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'af-results-'))), sleep = ms => new Promise(r => setTimeout(r, ms)); test.after(() => fs.rmSync(T, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
store.init(path.join(T, 'store')); const put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); return f; };
const from = path.join(T, 'copy'), top = path.join(T, 'project'); fs.mkdirSync(from); fs.mkdirSync(top); const take = (a, text, o) => results.take(a, { text, from, top, ...o }), read = f => fs.readFileSync(path.join(top, f), 'utf8');

test('the RESULT line is for the factory: you read the answer without it', () => {
  assert.deepEqual(results.split('Your CV is ready.\n\nRESULT: output/cv.pdf\n- **RESULT:** `my letter.docx`'), { text: 'Your CV is ready.', files: ['output/cv.pdf', 'my letter.docx'] });
  assert.equal(results.split('The result: it works.').files.length, 0); assert.equal(results.split('RESULT: a.pdf').text, 'It is done.');
  assert.match(goals.prompt('Make a CV'), /RESULT: path\/to\/file\.pdf/); assert.ok(!/offered for deployment/.test(goals.prompt('Make a CV')));
});
test('a finished file lands in the project folder, and a file of yours is never overwritten', () => {
  put(path.join(from, 'output/cv.pdf'), 'one'); take('a', 'Ready.\nRESULT: output/cv.pdf', { changed: ['build.py'] }); assert.equal(read('output/cv.pdf'), 'one'); assert.ok(results.isDoc('a')); assert.equal(results.view('a')[0].name, 'cv.pdf');
  put(path.join(from, 'output/cv.pdf'), 'two'); take('a', 'I made it shorter.'); assert.equal(read('output/cv.pdf'), 'two', 'a new version of its own file replaces it, also when the line is forgotten'); assert.equal(results.view('a').length, 1);
  put(path.join(top, 'output/cv.pdf'), 'changed by me'); put(path.join(from, 'output/cv.pdf'), 'three'); take('a', 'RESULT: output/cv.pdf'); assert.equal(read('output/cv.pdf'), 'changed by me'); assert.equal(read('output/cv (2).pdf'), 'three');
  put(path.join(from, 'old.pdf'), 'x'); put(path.join(top, 'old.pdf'), 'y'); take('old', 'See `old.pdf`.', { old: true }); assert.equal(read('old.pdf'), 'y'); assert.ok(!fs.existsSync(path.join(top, 'old (2).pdf')));
});
test('only real files of the job count, and a software change stays a software change', () => {
  put(path.join(T, 'secret.pdf'), 's'); assert.equal(take('b', 'RESULT: ../secret.pdf\nRESULT: missing.pdf'), null); put(path.join(from, 'run.exe'), 'x'); assert.equal(take('b', 'RESULT: run.exe'), null);
  put(path.join(from, 'sample.pdf'), 's'); assert.equal(take('c', 'The shop can export invoices, see sample.pdf.', { changed: ['src/export.js'] }), null); assert.equal(results.isDoc('c'), false);
  assert.equal(take('d', 'The report is in sample.pdf.', { changed: ['notes.md'] }).files.length, 1); assert.equal(take('e', 'I read sample.pdf.', { since: Date.now() + 1e5 }), null, 'a file that was there before is no result');
  assert.throws(() => results.open('nobody', 0), /don’t know this file/); fs.rmSync(path.join(top, 'sample.pdf')); assert.throws(() => results.open('d', 0), /no longer at/); assert.equal(results.view('d')[0].gone, true);
});
test('the ending for a document says done and where it is, never deploy or live', async () => {
  const { outcome } = await import(pathToFileURL(path.join(ROOT, 'public/outcome.js')).href), g = { state: 'ready', agent: 'x', results: [{ name: 'cv.pdf', folder: 'C:\\cv' }], where: { piece: 'in' } }, v = { state: 'ready', tests: true, pieces: [] };
  for (const o of [outcome(g, v), outcome({ ...g, where: { deploy: 'sent' } }, v)]) { assert.equal(o.title, 'Done. Here is your file.'); assert.equal(o.deploy, false); assert.equal(o.files, true); assert.match(o.more, /Saved in C:\\cv/); assert.ok(!/deploy|live|version|release/i.test(JSON.stringify([o.title, o.todo, o.more]))); }
  assert.equal(outcome({ ...g, results: [] }, v).deploy, true, 'software still gets its button');
});

const fake = `
const fs = require('fs'), path = require('path'), a = process.argv.slice(2), v = k => a[a.indexOf(k) + 1]; let text = '';
if (!a.includes('-p')) process.exit(0);
process.stdin.on('data', d => text += d).on('end', () => {
  if (a.includes('json')) { fs.writeFileSync(path.join(process.env.FAKE_DIR, 'asked.json'), JSON.stringify({ a, text })); const said = text.split('The owner says:').pop(); return console.log(JSON.stringify({ result: /shop/.test(said) ? 'I start.\\n>> start: Change the shop' : /photo/.test(said) ? 'I go on.\\n>> continue ' + /^- (B\\d+) Make a CV/m.exec(text)[1] + ': Use this photo' : 'I start on your CV.\\n>> start: Make a CV from the attached notes' })); }
  const id = a.includes('--resume') ? v('--resume') : v('--session-id'), cwd = process.cwd(), file = path.join(process.env.FAKE_DIR, 'projects', 'p', id + '.jsonl'), put = o => fs.appendFileSync(file, JSON.stringify({ timestamp: new Date().toISOString(), cwd, sessionId: id, version: '2.1.1', ...o }) + '\\n');
  put({ type: 'user', message: { role: 'user', content: text } }); const end = s => { put({ type: 'assistant', message: { role: 'assistant', id: 'e' + Date.now(), content: [{ type: 'text', text: s }], stop_reason: 'end_turn', usage: { output_tokens: 50 } } }); console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: s })); };
  if (/^Change the shop/.test(text)) { fs.writeFileSync('shop.js', '1'); return end('The shop is better.'); }
  const got = [...text.matchAll(/^- (.+\\.(?:md|png))$/gm)].map(m => fs.readFileSync(m[1].trim(), 'utf8')).join('+'); fs.mkdirSync('output/pdf', { recursive: true }); fs.writeFileSync('output/pdf/cv.pdf', 'CV from ' + got); fs.writeFileSync('build.py', 'print(' + Date.now() + ')'); end('Your CV is ready.\\n\\nRESULT: output/pdf/cv.pdf');
});`;
test('from an attached file in the first message to the PDF in your folder, with nothing to deploy', { timeout: 100e3 }, async () => {
  const sh = (d, ...x) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...x], { cwd: d, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim(), bin = path.join(T, 'bin'), cfg = path.join(T, 'claude'), proj = path.join(T, 'proj'), KEY = 'k'.repeat(48), js = path.join(bin, 'fake.js'), W = process.platform === 'win32';
  for (const d of [bin, proj, path.join(cfg, 'projects', 'p')]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(js, fake); if (W) fs.writeFileSync(path.join(bin, 'claude.cmd'), `@"${process.execPath}" "${js}" %*\r\n`); else fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`, { mode: 0o755 });
  sh(proj, 'init', '-q', '-b', 'main'); sh(proj, 'config', 'core.autocrlf', 'false'); put(path.join(proj, '.gitignore'), 'output/\n'); put(path.join(proj, 'package.json'), JSON.stringify({ name: 'x', scripts: { test: 'node -e 0' } })); sh(proj, 'add', '-A'); sh(proj, 'commit', '-qm', 'First');
  put(path.join(cfg, 'projects', 'p', '99999999-9999-4999-8999-999999999999.jsonl'), JSON.stringify({ type: 'user', cwd: proj, timestamp: new Date().toISOString(), message: { role: 'user', content: 'hello' } }) + '\n');
  const port = await new Promise(ok => { const s = require('net').createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); }), git = W ? path.dirname(execFileSync('where', ['git']).toString().split(/\r?\n/)[0]) : '', PATH = W ? [bin, git, path.dirname(process.execPath), path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')].join(';') : bin + ':' + process.env.PATH;
  const env = { ...process.env, AGENT_FACTORY_HOME: path.join(T, 'home'), FACTORY_KEY: KEY, FAKE_DIR: cfg }; for (const k of Object.keys(env)) if (/^path$/i.test(k)) delete env[k]; env.PATH = PATH; delete env.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--port', String(port), '--dir', cfg], { stdio: ['ignore', 'pipe', 'pipe'], env }); let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d);
  const ask = (m, p, body, headers = {}) => new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port, path: p, method: m, headers }, r => { let s = ''; r.on('data', d => s += d).on('end', () => ok({ code: r.statusCode, body: s })); }); q.on('error', no); q.end(body); }), mine = { 'X-Factory-Key': KEY, Origin: 'http://127.0.0.1:' + port };
  const until = async (f, what) => { for (let i = 0; i < 90; i++) { const v = await f().catch(() => null); if (v) return v; await sleep(200); } throw new Error('Waited too long for ' + what + '\n' + out.slice(-1500)); };
  const floor = Buffer.from(W ? proj.toLowerCase() : proj).toString('base64url'), page = async () => JSON.parse((await ask('GET', '/floor?key=' + floor)).body), act = (what, o) => ask('POST', '/act/' + what, JSON.stringify(o), mine), upload = async (name, s) => JSON.parse((await ask('POST', '/upload', s, { ...mine, 'X-File-Name': name })).body).id;
  try {
    await until(async () => (await page()).key, 'the floor'); await until(async () => (await page()).next?.on && (await page()).code?.git, 'the project'); const notes = await upload('notes.md', 'my notes');
    await until(async () => { const r = await act('talk', { floor, text: 'Make me a CV', files: [notes] }); out += r.body; return r.code === 200 && (await page()).goals.length; }, 'the first message');
    const asked = JSON.parse(fs.readFileSync(path.join(cfg, 'asked.json'), 'utf8')); assert.match(asked.text, /ATTACHED TO THIS MESSAGE[\s\S]*notes\.md/); assert.ok(asked.a.includes('--add-dir'), 'the manager may read it');
    const g = await until(async () => (await page()).goals.find(g => g.state === 'ready' && g.results.length), 'the CV'); assert.equal(g.said, 'Your CV is ready.'); assert.equal(g.results[0].name, 'cv.pdf'); const pdf = path.join(proj, 'output/pdf/cv.pdf'); assert.equal(fs.readFileSync(pdf, 'utf8'), 'CV from my notes', 'the attached file reached the agent, and its file reached the project folder');
    const p = await until(async () => { const p = await page(); return p.next.state === 'kept' && p; }, 'the helper files to be kept'); assert.equal(p.next.n, 0); assert.equal(p.talk.log[0].files[0].name, 'notes.md'); assert.ok(!/deploy|not live|version/i.test(JSON.stringify([p.talk, p.goals])), 'nothing to deploy'); assert.equal(sh(proj, 'status', '--porcelain'), '');
    const photo = await upload('photo.png', 'my photo'); assert.equal((await act('talk', { floor, text: 'Use this photo', files: [photo] })).code, 200); await until(async () => fs.readFileSync(pdf, 'utf8') === 'CV from my photo', 'the same agent to get the new file only'); const again = await until(async () => { const l = (await page()).goals; return l[0].state === 'ready' && l; }, 'its end'); assert.equal(again.length, 1); assert.equal(again[0].results.length, 1);
    await act('talk', { floor, text: 'Now change the shop' }); const s = await until(async () => { const p = await page(); return p.next.state === 'ready' && p; }, 'a software change to be offered'); assert.equal(s.next.n, 1); assert.deepEqual(s.goals.find(g => /shop/.test(g.text)).results, []);
    assert.equal((await act('open_file', { agent: g.agent, n: 7 })).code, 400);
  } finally { child.kill(); await new Promise(r => child.on('close', r)); }
});
