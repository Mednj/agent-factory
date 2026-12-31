// The task board, the night shift, experience with its trophies, and each floor's theme.
'use strict';
const crypto = require('crypto'), { spawn } = require('child_process'), store = require('./store'), review = require('./review');
let F = {}; exports.init = f => { F = f; }; // from the server: launch, busy, boost, unboost, floors, limit, notice, name
const cut = (s, n) => { s = String(s ?? '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
/* ---------- task board ---------- */
const B = () => store.get('board', { tasks: [], auto: {} }), saveB = () => store.save('board'), task = id => { const t = B().tasks.find(t => t.id === id); if (!t) throw new Error('This task no longer exists.'); return t; };
const MODES = ['default', 'acceptEdits', 'auto'], fails = {};
exports.add = (floor, text, o) => { const mode = o.mode; text = String(text || '').trim(); if (!text && !o.files?.length) throw new Error('Write the task first.'); text ||= 'Look at the files I attached and tell me what they are.'; if (!MODES.includes(mode)) throw new Error('Choose the permissions.'); if (B().tasks.filter(t => t.floor === floor && t.status === 'todo').length >= 50) throw new Error('This board is full. Finish or remove some tasks first.'); const t = { id: crypto.randomUUID(), floor, text: cut(text, 6000), mode, model: o.model || '', effort: o.effort || '', files: o.files || [], status: 'todo', at: Date.now() }; B().tasks.push(t); saveB(); exports.did('board'); return { id: t.id }; };
exports.remove = id => { const t = task(id); if (t.status === 'doing') throw new Error('Stop the agent first.'); B().tasks = B().tasks.filter(x => x !== t); saveB(); };
exports.first = id => { const t = task(id), l = B().tasks; l.splice(l.indexOf(t), 1); l.unshift(t); saveB(); };
exports.again = id => { const t = task(id); if (t.status === 'doing') throw new Error('An agent is on it.'); t.status = 'todo'; t.why = ''; saveB(); };
exports.done = id => { const t = task(id); if (t.status !== 'check') throw new Error('This task isn’t waiting for a check.'); t.status = 'done'; saveB(); };
exports.auto = (floor, on) => { B().auto[floor] = !!on; fails[floor] = 0; saveB(); };
const TAIL = '\n\nWhen you finish, answer with a short summary in plain words: what you changed, how you tested it, and what I should check. Don\'t push, publish or deploy anything unless the task says so.';
exports.start = async id => {
  const t = task(id); if (t.status !== 'todo') throw new Error('This task isn’t in the to-do column.'); t.status = 'doing'; t.started = Date.now(); t.why = ''; saveB();
  try {
    t.agent = await F.launch({ floor: t.floor, text: t.text + TAIL, mode: t.mode, model: t.model, effort: t.effort, files: t.files, title: t.text, done: r => {
      t.ended = Date.now(); if (r.limited) { t.status = 'todo'; t.why = 'The usage limit was reached.'; } else if (r.stopped) { t.status = 'todo'; t.why = 'You stopped it.'; if (B().auto[t.floor]) exports.auto(t.floor, false); } else if (r.ok) { t.status = 'check'; t.result = cut(r.text, 1500); fails[t.floor] = 0; exports.earn(t.floor, 25, 'tasks'); }
      else { t.status = 'failed'; t.why = cut(r.why, 300); fails[t.floor] = (fails[t.floor] || 0) + 1; if (fails[t.floor] > 1 && (B().auto[t.floor] || N().active)) { exports.auto(t.floor, false); if (N().active) N().skip = [...(N().skip || []), t.floor]; F.notice(`Two tasks in a row failed on ${F.name(t.floor)}, so its board stopped.`); } } saveB();
    } }); saveB();
  } catch (e) { t.status = 'todo'; t.why = e.message; saveB(); throw e; }
};
const starting = new Set();
function pickUp() { // a free floor takes the next task
  if (F.limit()) return; const n = N(), floors = new Set(B().tasks.filter(t => t.status === 'todo').map(t => t.floor));
  for (const f of floors) { const night = n.active && n.work === 'board' && n.floors.includes(f) && !n.skip?.includes(f); if (!(B().auto[f] || night) || starting.has(f) || F.busy(f) || B().tasks.some(t => t.floor === f && t.status === 'doing')) continue; const t = B().tasks.find(t => t.floor === f && t.status === 'todo'); starting.add(f); if (night && !B().auto[f]) t.mode = n.mode; exports.start(t.id).catch(e => { exports.auto(f, false); if (N().active) n.skip = [...(n.skip || []), f]; F.notice(`${F.name(f)}: ${e.message}`); }).finally(() => starting.delete(f)); }
}
exports.board = floor => { const l = B().tasks.filter(t => t.floor === floor), old = l.filter(t => t.status === 'done').slice(-10); return { auto: !!B().auto[floor], tasks: [...l.filter(t => t.status !== 'done'), ...old] }; };
exports.counts = floor => { const c = { todo: 0, doing: 0, check: 0, failed: 0 }; for (const t of B().tasks) if (t.floor === floor && t.status in c) c[t.status]++; return { ...c, auto: !!B().auto[floor] }; };
/* ---------- night shift ---------- */
const N = () => store.get('night', { on: false, start: '23:30', end: '07:00', floors: [], work: 'board', goal: '', mode: 'auto', repeat: false, active: false }), saveN = () => store.save('night'), T = /^([01]\d|2[0-3]):[0-5]\d$/;
const near = (hm, now, dir) => { const d = new Date(now), [h, m] = hm.split(':'); d.setHours(+h, +m, 0, 0); if (dir < 0 && +d > now) d.setDate(d.getDate() - 1); if (dir > 0 && +d <= now) d.setDate(d.getDate() + 1); return +d; };
exports.plan = p => {
  if (!T.test(p.start) || !T.test(p.end) || p.start === p.end) throw new Error('Choose a start and an end time.'); if (!Array.isArray(p.floors) || !p.floors.length || p.floors.length > 8) throw new Error('Choose between 1 and 8 projects.'); if (!['board', 'goal'].includes(p.work) || !MODES.includes(p.mode)) throw new Error('Choose what the night shift does.'); if (p.work === 'goal' && !String(p.goal || '').trim()) throw new Error('Write the goal.');
  if (N().active) throw new Error('The night shift is running. Stop it first.'); Object.assign(N(), { on: true, start: p.start, end: p.end, floors: p.floors.map(String), work: p.work, goal: cut(p.goal, 4000), mode: p.mode, repeat: !!p.repeat, last: 0 }); saveN();
};
exports.cancel = () => { const n = N(); if (n.active) finish('You stopped it.'); n.on = false; saveN(); };
function begin(now) {
  const n = N(); Object.assign(n, { active: true, began: now, ends: near(n.end, now, 1), last: near(n.start, now, -1), skip: [], tokens: F.tokens() }); saveN(); awake(true); F.notice('The night shift has started.');
  if (n.work === 'goal') for (const f of n.floors) try { F.boost({ floor: f, text: n.goal, mode: n.mode, until: 'night', resume: true }); } catch (e) { F.notice(`${F.name(f)}: ${e.message}`); }
}
function finish(why) {
  const n = N(), now = Date.now(); n.active = false; if (!n.repeat) n.on = false; awake(false); const boosts = []; for (const f of n.floors) { const b = F.boostOf(f); if (b && b.at >= n.began - 5000) { boosts.push({ floor: f, name: F.name(f), rounds: b.round, why: b.state === 'ended' ? b.why : 'The night was over.', agent: b.id }); if (b.state !== 'ended') F.unboost(f); } }
  const l = B().tasks.filter(t => n.floors.includes(t.floor) && (t.ended || 0) >= n.began), r = { id: crypto.randomUUID(), from: n.began, to: now, why, boosts, tokens: Math.max(0, F.tokens() - (n.tokens || 0)), done: l.filter(t => t.status === 'check' || t.status === 'done').map(t => ({ floor: t.floor, name: F.name(t.floor), text: cut(t.text, 160), result: cut(t.result, 700), agent: t.agent })), failed: l.filter(t => t.status === 'failed').map(t => ({ floor: t.floor, name: F.name(t.floor), text: cut(t.text, 160), why: t.why })), left: B().tasks.filter(t => n.floors.includes(t.floor) && t.status === 'todo').length, reviews: review.since(n.began).map(x => ({ id: x.id, floor: x.floor, name: F.name(x.floor), title: cut(x.title, 100), files: x.files, add: x.add, del: x.del })) };
  const rs = store.get('nights', []); rs.unshift(r); rs.length = Math.min(rs.length, 30); store.save('nights'); saveN(); exports.earn(n.floors[0], 50, 'nights'); F.notice('The night shift is over. Your report is ready in the CEO office.');
}
let pc = null; function awake(on) { // Windows only: ask the PC not to fall asleep while the shift runs
  if (!on) { pc?.kill(); pc = null; return; } if (process.platform !== 'win32' || pc) return;
  const cmd = `$k=Add-Type -PassThru -Name P -Namespace AF -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'; while(Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue){[void]$k::SetThreadExecutionState([uint32]2147483649); Start-Sleep 40}`; // stops by itself when the factory does
  pc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore' }); pc.on('error', () => { pc = null; }); pc.on('exit', () => { pc = null; });
}
process.on('exit', () => pc?.kill());
exports.tick = now => {
  const n = N(); if (n.on && !n.active) { const s = near(n.start, now, -1); if (s !== n.last && now < near(n.end, s, 1)) begin(now); }
  if (n.active) { if (!pc) awake(true); const idle = n.floors.every(f => { const b = F.boostOf(f); return !F.busy(f) && (n.work === 'goal' ? !b || b.state === 'ended' : n.skip?.includes(f) || !B().tasks.some(t => t.floor === f && t.status === 'todo')); }); if (now >= n.ends) finish('The night was over.'); else if (idle && now - n.began > 15e3) { if ((n.quiet ||= now) < now - 10e3) { n.quiet = 0; finish('All the work was finished.'); } } else n.quiet = 0; }
  pickUp();
};
exports.leave = floor => { if (B().auto[floor]) exports.auto(floor, false); const n = N(); if (n.active || !n.floors?.includes(floor)) return; n.floors = n.floors.filter(f => f !== floor); if (!n.floors.length) n.on = false; saveN(); }; // a removed floor starts nothing by itself
exports.night = () => { const { tokens, skip, quiet, last, ...n } = N(), r = store.get('nights', [])[0]; return { ...n, report: r ? { id: r.id, to: r.to } : null }; };
exports.nights = () => store.get('nights', []).slice(0, 7);
exports.recover = () => { let c = false; for (const t of B().tasks) if (t.status === 'doing') { t.status = 'todo'; t.why = 'The factory was closed while an agent worked on it.'; c = true; } if (c) saveB(); };
/* ---------- experience and trophies ---------- */
const X = () => store.get('xp', { floors: {}, counts: {}, trophies: {} }), level = xp => Math.floor(Math.sqrt(xp / 40)) + 1;
const TROPHIES = exports.TROPHIES = [['first', 'First day', 'An agent finishes its first job', c => c.turns >= 1], ['ten', 'Good team', 'Agents finish 10 jobs', c => c.turns >= 10], ['hundred', 'Machine', 'Agents finish 100 jobs', c => c.turns >= 100], ['board', 'Organised', 'Finish 5 tasks from a board', c => c.tasks >= 5], ['boost', 'Rocket', 'Finish 3 boost rounds', c => c.rounds >= 3], ['night', 'Night owl', 'Finish a night shift', c => c.nights >= 1], ['review', 'Sharp eye', 'Check 5 changes at the review desk', c => c.reviews >= 5], ['crowd', 'Full house', '3 agents work at the same time', c => c.crowd >= 3], ['level5', 'High floor', 'A floor reaches level 5', c => c.level >= 5], ['party', 'Party boss', 'Throw a party', c => c.party >= 1], ['shop', 'Interior designer', 'Buy 5 things in the shop', c => c.bought >= 5], ['days', 'On a mission', 'Finish all missions on 3 days', c => c.days >= 3]];
exports.earn = (floor, n, what) => {
  const x = X(), f = x.floors[floor] ||= { xp: 0 }, was = level(f.xp); f.xp += n; x.coins = (x.coins || 0) + n; exports.did(what); if (what) x.counts[what] = (x.counts[what] || 0) + 1; const now = level(f.xp); x.counts.level = Math.max(x.counts.level || 1, now);
  if (now > was) F.notice(`${F.name(floor)} is now level ${now}!`, 'level'); trophies(); store.save('xp');
};
function trophies() { const x = X(); for (const [id, name, , ok] of TROPHIES) if (!x.trophies[id] && ok(x.counts)) { x.trophies[id] = Date.now(); F.notice(`New trophy: ${name}`, 'trophy'); } }
/* ---------- coins, the shop and the missions of the day ---------- */
const SHOP = { arcade: ['Arcade machine', 120, 'Agents play here on their break'], pingpong: ['Ping-pong table', 200, 'With a ball that never stops'], robot: ['Cleaning robot', 90, 'Drives around the floor'], disco: ['Disco ball', 160, 'Small lights all over the room'], lights: ['String lights', 60, 'Warm lights along the windows'], pizza: ['Pizza', 25, 'On the meeting table'], duck: ['Rubber duck', 30, 'Every developer needs one'], poster: ['Rocket poster', 40, 'For the wall by the door'], jungle: ['Jungle corner', 80, 'Three more plants'], tree: ['Bonsai', 110, 'A small tree in the lounge'] };
exports.coins = () => X().coins || 0; exports.things = f => (X().things || {})[f] || []; exports.shop = () => ({ coins: exports.coins(), items: Object.entries(SHOP).map(([id, [name, price, what]]) => ({ id, name, price, what, on: Object.entries(X().things || {}).filter(([, l]) => l.includes(id)).map(([f]) => f) })) });
exports.buy = (item, floor) => { const s = Object.hasOwn(SHOP, item) && SHOP[item], x = X(); if (!s) throw new Error('The shop doesn’t have this.'); const l = (x.things ||= {})[floor] ||= []; if (l.includes(item)) throw new Error('This floor already has one.'); if ((x.coins || 0) < s[1]) throw new Error(`You need ${s[1] - (x.coins || 0)} more coins.`); x.coins -= s[1]; l.push(item); x.counts.bought = (x.counts.bought || 0) + 1; exports.did('buy'); trophies(); store.save('xp'); };
const MISSIONS = { floors: ['Visit 3 different floors', 3, 15], pet: ['Pet an office animal', 1, 10], turns: ['Have an agent finish a job', 1, 25], tasks: ['Finish a task from a board', 1, 25], review: ['Check a change at the review desk', 1, 20], manager: ['Talk to a manager', 1, 10], board: ['Put a task on a board', 1, 10], sound: ['Put some music on', 1, 10], voice: ['Give a voice command', 1, 15], report: ['Read the reports', 1, 10] }, GAME = ['floors', 'pet', 'manager', 'sound', 'voice', 'report'];
function today() { const d = new Date().toLocaleDateString('sv'), x = X(); if (x.day?.d !== d) { const h = s => [...crypto.createHash('md5').update(d + s).digest()].reduce((a, b) => a * 7 + b, 0), pick = (l, n) => [...l].sort((a, b) => h(a) % 997 - h(b) % 997).slice(0, n); x.day = { d, l: [...pick(GAME, 2), ...pick(['turns', 'tasks', 'review', 'board'], 1)].map(id => ({ id, n: 0, seen: [] })), paid: false }; store.save('xp'); } return x.day; }
exports.did = (what, extra) => { const m = today().l.find(m => m.id === what); if (!m || m.n >= MISSIONS[what][1]) return; if (what === 'floors') { extra = String(extra || '').slice(0, 300); if (m.seen.includes(extra)) return; m.seen.push(extra); } m.n++; if (m.n >= MISSIONS[what][1]) { X().coins = (X().coins || 0) + MISSIONS[what][2]; F.notice?.(`Mission done: ${MISSIONS[what][0]}. +${MISSIONS[what][2]} coins`, 'coins'); } store.save('xp'); };
exports.missions = () => { const d = today(); return { paid: d.paid, l: d.l.map(m => ({ id: m.id, name: MISSIONS[m.id][0], n: m.n, of: MISSIONS[m.id][1], coins: MISSIONS[m.id][2] })) }; };
exports.claim = () => { const d = today(); if (d.paid || !d.l.every(m => m.n >= MISSIONS[m.id][1])) throw new Error('Finish all three missions first.'); d.paid = true; X().coins = (X().coins || 0) + 30; X().counts.days = (X().counts.days || 0) + 1; trophies(); store.save('xp'); return 30; };
exports.crowd = n => { const x = X(); if (n > (x.counts.crowd || 0)) { x.counts.crowd = n; trophies(); store.save('xp'); } };
exports.count = what => { const x = X(); x.counts[what] = (x.counts[what] || 0) + 1; trophies(); store.save('xp'); };
exports.level = floor => { const xp = X().floors[floor]?.xp || 0, l = level(xp), a = 40 * (l - 1) ** 2, b = 40 * l ** 2; return { n: l, xp, p: Math.round((xp - a) / (b - a) * 100), next: b - xp }; };
exports.cabinet = () => TROPHIES.map(([id, name, how]) => ({ id, name, how, at: X().trophies[id] || 0 }));
/* ---------- themes ---------- */
const LOOKS = ['classic', 'neon', 'forest', 'space']; exports.theme = f => store.get('themes', {})[f] || 'classic';
exports.setTheme = (f, t) => { if (!LOOKS.includes(t)) throw new Error('I don’t know this theme.'); store.get('themes', {})[f] = t; store.save('themes'); };
