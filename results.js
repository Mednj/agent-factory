// Results: when what you asked for is itself a file (a CV, a PDF, a report), the job ends with that file, not with a deployment.
// The agent names it on a RESULT line. Its folder is a copy of the project, so the file is put in the same place in your real
// project folder at once, also when the project keeps such files out of its history. A different file of yours that is
// already there is never overwritten: the new one gets a number behind its name.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process'), store = require('./store');
const LINE = /^[\s>*-]*`?\**RESULT\**:\**\s*(.+?)\s*$/gm, MOST = 12, KINDS = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|epub|rtf|csv|txt|md|html?|png|jpe?g|gif|webp|zip|ics|mp3|mp4)$/i;
const PAPER = /[^\s`"'<>|*()[\]]*\.(?:pdf|docx|xlsx|pptx|odt|ods|odp|epub)\b/gi, QUOTED = /[`"“]([^`"“”\n]+\.(?:pdf|docx|xlsx|pptx|odt|ods|odp|epub))[`"”]/gi;
const CODE = /\.(?:[cm]?[jt]sx?|py|rb|go|rs|java|kt|cs|c|cc|cpp|h|hpp|php|swift|vue|svelte|css|scss|html?|sql|sh|ps1|bat|cmd|toml|gradle)$/i;
exports.ASK = ' If what the owner asked for is itself a file to open, such as a CV, a PDF, a report or a spreadsheet, and not a change to software, then say in the first sentence that it is done, don\'t talk about versions, releases or going live, and end with one line for each finished file, with its path in your folder: RESULT: path/to/file.pdf. Those files are put in the owner\'s project folder by themselves. Never write a RESULT line for a change to a program or a website.';
const data = () => store.get('results', {}), save = () => { const d = data(), k = Object.keys(d); if (k.length > 300) for (const x of k.sort((a, b) => d[a].at - d[b].at).slice(0, 60)) delete d[x]; store.save('results'); };
exports.of = agent => Object.hasOwn(data(), agent || '') ? data()[agent] : null;
exports.isDoc = agent => !!exports.of(agent)?.doc;
exports.view = agent => { const r = exports.of(agent); return r?.doc ? r.files.map(f => ({ name: path.basename(f.path), folder: path.dirname(f.path), gone: !fs.existsSync(f.path) })) : []; };
exports.paths = () => new Set(Object.values(data()).flatMap(r => r.files.map(f => low(f.path))));
exports.low = p => low(p);
const low = p => { p = path.resolve(p); return process.platform === 'win32' ? p.toLowerCase() : p; };
// The answer without the RESULT lines, and the files they name.
exports.split = text => { const files = []; const t = String(text || '').replace(LINE, (m, f) => { files.push(f.replace(/^[`"“*]+|[`"”*.]+$/g, '').trim()); return ''; }).replace(/\n{3,}/g, '\n\n').trim(); return { text: t || (files.length ? 'It is done.' : ''), files: files.filter(Boolean) }; };
const mentioned = text => [...new Set([...[...String(text).matchAll(QUOTED)].map(m => m[1].trim()), ...(String(text).match(PAPER) || [])])];
const real = p => { try { return fs.realpathSync.native(p); } catch { return ''; } }, inside = (p, d) => { const r = path.relative(low(d), low(p)); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
const hash = f => crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex');
function locate(p, from, top) { // a file in the agent's folder, or already in the project itself; links that lead elsewhere don't count
  for (const base of [from, top]) { const f = path.resolve(base, p), r = real(f); if (r && fs.statSync(r).isFile() && KINDS.test(r)) for (const d of [from, top]) { const rd = real(d); if (rd && inside(r, rd)) return { file: r, rel: path.relative(rd, r), own: d === top }; } } return null;
}
const free = (to, h, mine) => { for (let i = 1; i < 100; i++) { const x = path.parse(to), p = i === 1 ? to : path.join(x.dir, `${x.name} (${i})${x.ext}`); if (!fs.existsSync(p)) return p; const now = hash(p); if (now === h || mine.has(low(p) + now)) return p; } throw new Error('there are too many files with this name already'); };
function deliver(src, rel, top, mine, old) {
  const h = hash(src), want = path.join(top, rel); if (old && fs.existsSync(want)) return { path: want, hash: h }; fs.mkdirSync(path.dirname(want), { recursive: true }); if (!inside(real(path.dirname(want)) + path.sep + 'x', real(top))) throw new Error('its folder leads outside the project');
  const to = free(want, h, mine); if (!fs.existsSync(to) || hash(to) !== h) fs.copyFileSync(src, to); return { path: to, hash: h };
}
// A job ended. from: the folder it worked in, top: your project folder, since: when it began, changed: names of the project files it changed.
exports.take = (agent, { text, from, top, since = 0, changed = [], old = false }) => { // old: a job from before; a file that is already in your project stays as it is
  const { files } = exports.split(text), before = exports.of(agent), mine = new Set(Object.values(data()).flatMap(r => r.files.map(f => low(f.path) + f.hash))), out = new Map(), failed = [];
  const fresh = f => { const s = fs.statSync(f); return Math.max(s.mtimeMs, s.ctimeMs) >= since - 2000; }, add = l => { if (l && !out.has(low(l.file)) && out.size < MOST) out.set(low(l.file), l); };
  for (const f of files) add(locate(f, from, top));
  if (!out.size && !changed.some(f => CODE.test(f))) for (const f of mentioned(text)) { const l = locate(f, from, top); if (l && fresh(l.file)) add(l); } // it forgot the line, but it made a paper and changed no program
  if (before?.doc) for (const f of before.files) if (f.src && fs.existsSync(f.src) && hash(f.src) !== f.hash) add(locate(f.src, from, top)); // a file from an earlier turn, made again
  if (!out.size) { if (before?.doc && changed.some(f => CODE.test(f))) { before.doc = false; save(); } return null; }
  const list = []; for (const l of out.values()) try { list.push({ src: l.file, ...(l.own ? { path: l.file, hash: hash(l.file) } : deliver(l.file, l.rel, real(top), mine, old)) }); } catch (e) { failed.push(`${path.basename(l.file)}: ${e.message}`); }
  if (list.length) { const kept = (before?.files || []).filter(f => !list.some(x => low(x.path) === low(f.path) || low(x.src) === low(f.src))); data()[agent] = { at: Date.now(), doc: true, files: [...list, ...kept].slice(0, MOST) }; save(); } return { files: list, failed };
};
exports.software = agent => { const r = exports.of(agent); if (r) { r.doc = false; save(); } }; // you said it was a change to the software after all
exports.open = (agent, n, how, bad) => { // your click: only files that a job delivered, never a path from the window
  const f = exports.of(agent)?.files[n]; if (!f) throw new Error('I don’t know this file.'); const there = fs.existsSync(f.path); if (!there && how !== 'folder') throw new Error('This file is no longer at ' + f.path); if (how !== 'folder' && !KINDS.test(f.path)) throw new Error('I don’t open this kind of file.');
  const W = process.platform === 'win32', M = process.platform === 'darwin', dir = path.dirname(f.path); if (!there && !fs.existsSync(dir)) throw new Error('Its folder is gone: ' + dir);
  const [c, a] = how === 'folder' ? W ? ['explorer', [there ? `/select,"${f.path}"` : `"${dir}"`]] : M && there ? ['open', ['-R', f.path]] : [M ? 'open' : 'xdg-open', [dir]] : W ? ['explorer', [`"${f.path}"`]] : [M ? 'open' : 'xdg-open', [f.path]];
  spawn(c, a, { stdio: 'ignore', detached: true, windowsVerbatimArguments: W }).on('error', e => bad?.(e.message)).unref();
};
