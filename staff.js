// Firing and rehiring. A fired agent's conversation moves to a drawer (.agent-factory/former) and can come back,
// until you delete it for good.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process');
let dir = ''; exports.init = home => { dir = path.join(home, 'former'); fs.mkdirSync(dir, { recursive: true }); };
function move(a, b) { fs.mkdirSync(path.dirname(b), { recursive: true }); try { fs.renameSync(a, b); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.cpSync(a, b, { recursive: true, errorOnExist: true, force: false }); fs.rmSync(a, { recursive: true, force: true }); } }
const UUID = /^[0-9a-f-]{36}$/, box = id => { if (!UUID.test(String(id))) throw new Error('I don’t know this employee.'); return path.join(dir, id); }, read = id => { try { return JSON.parse(fs.readFileSync(path.join(box(id), 'card.json'), 'utf8')); } catch { throw new Error('This employee is no longer in the drawer.'); } };
exports.fire = (s, who) => { // the conversation file, and the folder next to it with its helpers
  const id = crypto.randomUUID(), b = path.join(dir, id), side = s.file.replace(/\.jsonl$/, ''), card = { id, agent: s.id, file: s.file, title: who.title, floor: who.floor, name: who.name, person: who.person, chat: !!s.chat, at: Date.now(), size: fs.statSync(s.file).size };
  fs.mkdirSync(b, { recursive: true }); fs.writeFileSync(path.join(b, 'card.json'), JSON.stringify(card)); move(s.file, path.join(b, 'chat.jsonl')); if (!s.chat && side !== s.file && fs.existsSync(side)) { move(side, path.join(b, 'helpers')); } return card;
};
exports.rehire = id => { const c = read(id), b = box(id); if (fs.existsSync(c.file)) throw new Error('This agent is already back.'); const h = path.join(b, 'helpers'); if (fs.existsSync(h)) move(h, c.file.replace(/\.jsonl$/, '')); move(path.join(b, 'chat.jsonl'), c.file); const now = new Date(); fs.utimesSync(c.file, now, now); fs.rmSync(b, { recursive: true, force: true }); return c; };
exports.forget = id => { read(id); fs.rmSync(box(id), { recursive: true, force: true }); };
exports.former = () => { let l; try { l = fs.readdirSync(dir); } catch { return []; } return l.filter(n => UUID.test(n)).map(n => { try { const { file, ...c } = read(n); return c; } catch { return null; } }).filter(Boolean).sort((a, b) => b.at - a.at); };
/* ---------- new projects ---------- */
const git = (args, cwd, ms) => new Promise((ok, no) => { const c = spawn('git', args, { cwd, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }); let err = ''; const t = setTimeout(() => c.kill(), ms); c.stderr.on('data', d => { err = (err + d).slice(-500); }); c.on('error', () => { clearTimeout(t); no(new Error('Git isn’t installed on this computer.')); }); c.on('close', code => { clearTimeout(t); code === 0 ? ok() : no(new Error('Git answered: ' + (err.trim().split('\n').pop() || 'it stopped'))); }); });
exports.repo = d => git(['init', '-q'], d, 20e3);
exports.clone = async (url, into) => { const m = /^https:\/\/([\w.-]+)\/([\w.~-]+(?:\/[\w.~-]+)+?)(?:\.git)?\/?$/.exec(String(url).trim()); if (!m) throw new Error('Paste an address like https://github.com/name/project'); const name = m[2].split('/').pop(), d = path.join(into, name); if (/^\.+$/.test(name) || fs.existsSync(d)) throw new Error(`There is already a folder named ${name} here.`); await git(['clone', '-q', '--', m[0].replace(/\/$/, ''), d], into, 10 * 60e3); return d; };
