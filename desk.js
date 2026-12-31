// What you can put into an order: files you attach, slash commands, project files, and messages that wait their turn.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { execFile } = require('child_process'), zlib = require('zlib'), store = require('./store');
const MAX = 50e6, UUID = /^[0-9a-f-]{36}$/; let dir = '', roots = [];
exports.MAX = MAX;
exports.init = (home, r) => {
  dir = path.join(home, 'uploads'); roots = r; fs.mkdirSync(dir, { recursive: true }); // files are kept for 30 days
  for (const f of fs.readdirSync(dir)) try { const p = path.join(dir, f); if (UUID.test(f) && Date.now() - fs.statSync(p).mtimeMs > 30 * 864e5) fs.rmSync(p, { recursive: true, force: true }); } catch { }
};
/* ---------- attached files ---------- */
const safe = n => { n = path.basename(String(n || '').replace(/\\/g, '/')).replace(/[<>:"|?*\x00-\x1f`$%!^&;]/g, '_').replace(/[. ]+$/, '').slice(-120); return !n || /^\.+$/.test(n) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) ? 'file_' + n : n; };
exports.receive = (req, name) => new Promise((ok, no) => {
  const id = crypto.randomUUID(), d = path.join(dir, id), n = safe(name), f = path.join(d, n), big = () => new Error('Files can be up to 50 MB each.'); if (Number(req.headers['content-length']) > MAX) { req.resume(); return no(big()); }
  fs.mkdirSync(d, { recursive: true }); const out = fs.createWriteStream(f, { flags: 'wx' }); let size = 0, over = false; const drop = e => { out.destroy(); fs.rm(d, { recursive: true, force: true }, () => no(e)); };
  req.on('data', b => { size += b.length; if (size > MAX && !over) { over = true; drop(big()); req.resume(); } else if (!over && !out.write(b)) { req.pause(); out.once('drain', () => req.resume()); } });
  req.on('aborted', () => { if (!over) { over = true; drop(new Error('The upload was interrupted.')); } }); out.on('error', e => { if (!over) { over = true; drop(e); } }); req.on('end', () => { if (!over) out.end(() => { readable(f); ok({ id, name: n, size }); }); });
});
const HEAD = '\n\nAttached files (read them first):\n';
exports.attach = (text, ids) => { // the text Claude gets, and the folders it may read them from
  if (!ids?.length) return { text, dirs: [] }; if (!Array.isArray(ids) || ids.length > 20) throw new Error('Attach up to 20 files at a time.'); const dirs = [], files = [];
  for (const id of ids) { const f = where(id); if (!f) throw new Error('An attached file is gone. Attach it again.'); dirs.push(path.dirname(f)); files.push(f); }
  const list = files.map(f => '- ' + f + (fs.existsSync(f + SIDE) ? ` (its text, easier to read: ${f + SIDE})` : '')).join('\n');
  return { text: (String(text || '').trim() ? String(text) : 'Look at the files I attached and tell me what they are.') + HEAD + list, dirs };
};
const where = exports.where = id => { if (!UUID.test(String(id)) || !dir) return null; try { const d = path.join(dir, String(id)), n = fs.readdirSync(d).find(x => !x.endsWith(SIDE)); return n ? path.join(d, n) : null; } catch { return null; } };
/* ---------- what you may attach in the conversation with the manager (the rules live in public/attach.js) ---------- */
const RULES = new Function(fs.readFileSync(path.join(__dirname, 'public', 'attach.js'), 'utf8').replace(/^export /gm, '') + '\nreturn { TYPES, MB, kindOf, fits };')();
exports.fits = RULES.fits; exports.kindOf = RULES.kindOf;
exports.forTalk = ids => { // the files of one message to the manager, checked: [{ id, name, size, kind, path, text }]
  if (ids == null) return []; if (!Array.isArray(ids) || ids.length > 10) throw new Error('Attach up to 10 files to one message.');
  return [...new Set(ids.map(String))].map(id => { const f = where(id); if (!f) throw new Error('An attached file is gone. Attach it again.'); const name = path.basename(f), size = fs.statSync(f).size, bad = RULES.fits(name, size); if (bad) throw new Error(bad); return { id, name, size, kind: RULES.kindOf(name), path: f, text: fs.existsSync(f + SIDE) ? f + SIDE : '' }; });
};
exports.picture = id => { const f = where(id); return f && RULES.kindOf(f) === 'picture' ? f : null; };
/* ---------- the words inside Word, Excel, PowerPoint and OpenDocument files, written next to them as plain text ---------- */
const SIDE = exports.SIDE = '.text.txt', OFFICE = /\.(docx|xlsx|pptx|odt|ods|odp)$/i;
function unzip(b) { // name -> Buffer, for the plain zip files these documents are
  const out = new Map(); let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip file');
  for (let i = 0, p = b.readUInt32LE(e + 16), n = b.readUInt16LE(e + 10); i < n && b.readUInt32LE(p) === 0x02014b50; i++) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), name = b.toString('utf8', p + 46, p + 46 + nl), at = b.readUInt32LE(p + 42); p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(start, start + size); if (method === 0) out.set(name, raw); else if (method === 8) out.set(name, zlib.inflateRawSync(raw, { maxOutputLength: 200e6 }));
  } return out;
}
const XML = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }, plain = s => s.replace(/<[^>]+>/g, '').replace(/&(#x?[\da-f]+|\w+);/gi, (m, c) => c[0] === '#' ? String.fromCodePoint(c[1].toLowerCase() === 'x' ? parseInt(c.slice(2), 16) : +c.slice(1)) : XML[c] ?? m);
const num = (a, b) => +/(\d+)\.xml$/.exec(a)[1] - +/(\d+)\.xml$/.exec(b)[1];
exports.words = file => { // the text of an office document, or ''
  const z = unzip(fs.readFileSync(file)), get = n => z.get(n)?.toString('utf8') || '', ext = path.extname(file).slice(1).toLowerCase(); let t = '';
  if (ext === 'docx') t = plain(get('word/document.xml').replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>|<\/w:p>/g, '\n'));
  else if (ext === 'pptx') t = [...z.keys()].filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(num).map((n, i) => `--- Slide ${i + 1} ---\n` + plain(get(n).replace(/<\/a:p>/g, '\n')).trim()).join('\n\n');
  else if (ext === 'xlsx') {
    const shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => plain(m[1]));
    t = [...z.keys()].filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort(num).map((n, i) => `--- Sheet ${i + 1} ---\n` + [...get(n).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r => [...r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => { const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1] ?? '', type = /\bt="(\w+)"/.exec(c[1])?.[1]; return type === 's' ? shared[+v] ?? '' : type === 'inlineStr' ? plain(c[2] || '') : plain(v); }).join('\t')).join('\n')).join('\n\n');
  } else t = plain(get('content.xml').replace(/<text:tab\/>/g, '\t').replace(/<text:line-break\/>|<\/text:p>|<\/text:h>|<\/table:table-row>/g, '\n').replace(/<\/table:table-cell>/g, '\t'));
  return t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 300000);
};
function readable(f) { if (OFFICE.test(f)) try { const t = exports.words(f); if (t) fs.writeFileSync(f + SIDE, t); } catch { } } // a broken file simply has no text
const A = () => store.get('agents', {}); // what each agent was started with, so it keeps its files, model and effort
exports.about = id => A()[id] || {};
exports.remember = (id, o) => { const a = A(), was = a[id] || {}; a[id] = { ...was, ...o, dirs: [...new Set([...(was.dirs || []), ...(o.dirs || [])])].slice(-30), at: Date.now() }; const k = Object.keys(a); if (k.length > 400) for (const x of k.sort((p, q) => a[p].at - a[q].at).slice(0, 100)) delete a[x]; store.save('agents'); return a[id]; };
/* ---------- project files, for @ ---------- */
const lists = new Map();
function files(cwd) {
  const c = lists.get(cwd); if (c && Date.now() - c.at < 15e3) return c.list;
  const list = new Promise(ok => execFile('git', ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=off', 'ls-files', '-co', '--exclude-standard', '-z'], { cwd, windowsHide: true, maxBuffer: 3e7 }, (e, out) => {
    if (!e) return ok(out.split('\0').filter(Boolean).slice(0, 50000)); const all = [], walk = (d, n) => { if (n > 6 || all.length > 5000) return; let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const f of l) { if (f.name === 'node_modules' || f.name[0] === '.') continue; const p = path.join(d, f.name); if (f.isDirectory()) walk(p, n + 1); else if (f.isFile()) all.push(path.relative(cwd, p).replace(/\\/g, '/')); } }; walk(cwd, 0); ok(all);
  })); lists.set(cwd, { at: Date.now(), list }); return list;
}
exports.find = async (cwd, q) => { q = String(q || '').toLowerCase(); const l = await files(cwd), rank = f => { const n = f.toLowerCase(), b = n.slice(n.lastIndexOf('/') + 1); return b.startsWith(q) ? 0 : b.includes(q) ? 1 : n.includes(q) ? 2 : 9; }; return l.map(f => [rank(f), f]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].length - b[1].length).slice(0, 10).map(x => x[1]); };
/* ---------- slash commands and skills ---------- */
const HIDE = new Set(['clear', 'exit', 'login', 'logout', 'heapdump', 'extra-usage']);
exports.learn = (cwd, names) => { const s = store.get('commands', {}); const l = names.filter(n => !HIDE.has(n)).slice(0, 300); if (JSON.stringify(s[cwd]) !== JSON.stringify(l)) { s[cwd] = l; store.save('commands'); } };
function about(file) { try { const m = /^---\s*\n([\s\S]*?)\n---/.exec(fs.readFileSync(file, 'utf8').slice(0, 4000).replace(/\r/g, '')); return (/^description:\s*["']?(.+?)["']?\s*$/m.exec(m?.[1] || '') || [])[1]?.slice(0, 160) || ''; } catch { return ''; } }
exports.commands = cwd => {
  const out = new Map([['compact', 'Shorten this agent’s memory of the conversation'], ['init', 'Write a CLAUDE.md that explains this project'], ['review', 'Review a pull request']]), known = store.get('commands', {})[cwd]; if (known) { for (const k of [...out.keys()]) if (!known.includes(k)) out.delete(k); for (const n of known) if (!out.has(n)) out.set(n, ''); }
  for (const base of [...roots, path.join(cwd, '.claude')]) {
    const walk = (d, pre, n) => { let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const f of l) if (f.isDirectory() && n < 3) walk(path.join(d, f.name), pre + f.name + ':', n + 1); else if (f.name.endsWith('.md')) out.set(pre + f.name.slice(0, -3), about(path.join(d, f.name))); }; walk(path.join(base, 'commands'), '', 0);
    try { for (const f of fs.readdirSync(path.join(base, 'skills'))) { const p = path.join(base, 'skills', f, 'SKILL.md'); if (fs.existsSync(p)) out.set(f, about(p)); } } catch { }
  }
  return [...out].map(([name, what]) => ({ name, what }));
};
/* ---------- choosing a folder ---------- */
exports.browse = p => {
  if (p === 'drives' && process.platform === 'win32') return { path: 'This PC', parent: '', dirs: 'CDEFGHIJKLMNOPQRSTUVWXYZAB'.split('').map(c => c + ':\\').filter(d => fs.existsSync(d)).map(d => ({ name: d, path: d })) };
  p = path.resolve(p || os.homedir()); let l; try { l = fs.readdirSync(p, { withFileTypes: true }); } catch { throw new Error('I can’t open this folder.'); } const up = path.dirname(p);
  return { path: p, parent: up !== p ? up : process.platform === 'win32' ? 'drives' : '', real: true, dirs: l.filter(f => f.isDirectory() && !/^[.$]/.test(f.name)).map(f => ({ name: f.name, path: path.join(p, f.name), project: ['.git', 'package.json', 'pom.xml', 'pyproject.toml', 'README.md', 'CLAUDE.md'].some(x => fs.existsSync(path.join(p, f.name, x))) })).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 400) };
};
exports.folder = (p, name) => {
  p = path.resolve(String(p || '')); if (name) { name = String(name).trim(); if (!name || safe(name) !== name) throw new Error('Choose a simpler folder name.'); p = path.join(p, name); if (fs.existsSync(p)) throw new Error('This folder already exists.'); fs.mkdirSync(p); }
  if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new Error('This folder doesn’t exist.'); if (p === path.dirname(p)) throw new Error('Choose a folder, not a whole drive.'); const l = store.get('folders', []); if (!l.some(f => f.path === p)) l.push({ path: p, at: Date.now() }); store.save('folders'); return p;
};
exports.folders = () => store.get('folders', []);
// Tests and tools run Claude in throwaway folders under the computer's temporary folder. Those are no projects, so they get
// no floor, unless you added the folder yourself. A factory that lives in the temporary folder is a test itself: it sees all.
const real = p => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } }, low = p => process.platform === 'win32' ? p.toLowerCase() : p, under = (p, d) => { const r = path.relative(low(d), low(p)); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
let temps = null; exports.throwaway = (p, home) => { temps ||= [...new Set([path.resolve(os.tmpdir()), real(os.tmpdir())])]; return temps.some(t => under(p, t)) && !temps.some(t => under(path.resolve(home), t) || under(real(home), t)) && !exports.folders().some(f => low(path.resolve(f.path)) === low(path.resolve(p))); };
