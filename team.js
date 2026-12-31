// The task board, the night shift, experience with its trophies, and each floor's theme.
'use strict';
const crypto = require('crypto'), { spawn } = require('child_process'), store = require('./store'), review = require('./review');
let F = {}; exports.init = f => { F = f; }; // from the server: launch, busy, boost, unboost, floors, limit, notice, name
const cut = (s, n) => { s = String(s ?? '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
/* ---------- task board ---------- */
// Like a small Jira: every task has a number, a type, a priority, a goal it belongs to, the checks that say it is done,
// can wait for another task, and keeps its history.
const B = () => store.get('board', { tasks: [], auto: {} }), saveB = () => store.save('board'), task = id => { const t = B().tasks.find(t => t.id === id); if (!t) throw new Error('This task no longer exists.'); return t; };
const MODES = ['default', 'acceptEdits', 'auto'], fails = {};
const PRIOS = exports.PRIOS = ['urgent', 'high', 'normal', 'low'], KINDS = exports.KINDS = ['feature', 'bug', 'chore', 'research'];
const rank = t => { const i = PRIOS.indexOf(t.prio); return i < 0 ? 2 : i; };
const note = (t, what, text) => { (t.log ||= []).push(text ? { at: Date.now(), what, text: cut(text, 400) } : { at: Date.now(), what }); if (t.log.length > 40) t.log.splice(0, t.log.length - 40); };
const blocker = t => { if (!t.after) return null; const d = B().tasks.find(x => x.id === t.after); return d && d.status !== 'done' && !d.ready ? d : null; }; // a removed task blocks nothing
// Work you sent back comes first: it was started already and its agent still remembers it. Then the most urgent, then the oldest.
const queue = floor => B().tasks.map((t, i) => [t, i]).filter(([t]) => t.floor === floor && t.status === 'todo').sort((a, b) => !!b[0].feedback - !!a[0].feedback || rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
const goalOf = s => cut(String(s ?? '').replace(/\s+/g, ' '), 60), checks = s => cut(String(s ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n'), 2000);
const nextUp = floor => queue(floor).find(t => !blocker(t));
function after(t, floor, id) { // "do this after #N": same floor, not done yet, and no loop
  if (!id) return ''; const d = B().tasks.find(x => x.id === id); if (!d || d.floor !== floor) throw new Error('Choose a task from this board.'); if (d.status === 'done') return '';
  for (let x = d, n = 0; x && n < 200; x = B().tasks.find(y => y.id === x.after), n++) if (t && x.id === t.id) throw new Error('These tasks would wait for each other forever.'); return d.id;
}
const pick = (v, list, def) => v == null || v === '' ? def : list.includes(v) ? v : (() => { throw new Error('I don’t know this choice: ' + v); })();
const room = (floor, more = 1) => { if (B().tasks.filter(t => t.floor === floor && t.status === 'todo').length + more > 50) throw new Error('This board is full. Finish or remove some tasks first.'); };
function make(floor, text, o) { // a new task, not on the board yet
  const seq = B().seq ||= {}, n = seq[floor] = (seq[floor] || B().tasks.filter(t => t.floor === floor).reduce((m, t) => Math.max(m, t.n || 0), 0)) + 1;
  const t = { id: crypto.randomUUID(), n, floor, text: cut(text, 6000), mode: o.mode, model: o.model || '', effort: o.effort || '', files: o.files || [], status: 'todo', at: Date.now(), prio: pick(o.prio, PRIOS, 'normal'), kind: pick(o.kind, KINDS, 'feature'), goal: goalOf(o.goal), done: checks(o.done), after: '' };
  note(t, 'created', o.from); return t;
}
exports.add = (floor, text, o) => {
  const mode = o.mode; text = String(text || '').trim(); if (!text && !o.files?.length) throw new Error('Write the task first.'); text ||= 'Look at the files I attached and tell me what they are.'; if (!MODES.includes(mode)) throw new Error('Choose the permissions.'); room(floor);
  const a = after(null, floor, o.after), t = make(floor, text, o); t.after = a; B().tasks.push(t); saveB(); exports.did('board'); return { id: t.id, n: t.n };
};
exports.addMany = (floor, o) => { // a whole plan at once: every task is checked first, so it lands complete or not at all
  const l = Array.isArray(o.tasks) ? o.tasks : []; if (!l.length) throw new Error('Tick at least one task.'); if (l.length > 12) throw new Error('Put at most 12 tasks on the board at once.'); if (!MODES.includes(o.mode)) throw new Error('Choose the permissions.'); room(floor, l.length);
  l.forEach((x, i) => { if (!String(x?.text || '').trim()) throw new Error(`Task ${i + 1} has no words.`); pick(x.prio, PRIOS); pick(x.kind, KINDS); if (x.after != null && x.after !== -1 && !(Number.isInteger(x.after) && x.after >= 0 && x.after < i)) throw new Error(`Task ${i + 1} can only wait for a task above it.`); });
  const made = l.map(x => make(floor, String(x.text).trim(), { mode: o.mode, prio: x.prio, kind: x.kind, done: x.done, goal: o.goal, from: o.from }));
  made.forEach((t, i) => { if (l[i].after != null && l[i].after >= 0) t.after = made[l[i].after].id; }); B().tasks.push(...made); saveB(); exports.did('board'); return { ids: made.map(t => t.id), n: made.map(t => t.n) };
};
exports.edit = (id, o) => { // change a task that nobody works on
  const t = task(id); if (t.status === 'doing') throw new Error('An agent is on it. Wait until it finishes.'); const was = [t.prio, t.kind, t.after, t.text, t.goal || '', t.done || ''];
  if (o.prio != null) t.prio = pick(o.prio, PRIOS, t.prio); if (o.kind != null) t.kind = pick(o.kind, KINDS, t.kind); if (o.after !== undefined) t.after = after(t, t.floor, o.after);
  if (o.text != null) { const s = String(o.text).trim(); if (!s) throw new Error('A task needs some words.'); t.text = cut(s, 6000); }
  if (o.goal != null) t.goal = goalOf(o.goal); if (o.done != null) t.done = checks(o.done);
  const changed = [t.prio !== was[0] && 'priority ' + t.prio, t.kind !== was[1] && 'type ' + t.kind, t.after !== was[2] && (t.after ? 'now waits for #' + (task(t.after).n || '?') : 'waits for nothing'), t.text !== was[3] && 'text changed', t.goal !== was[4] && (t.goal ? 'goal ' + t.goal : 'no goal'), t.done !== was[5] && 'checks changed'].filter(Boolean);
  if (changed.length) { note(t, 'edited', changed.join(', ')); saveB(); }
};
exports.remove = id => { const t = task(id); if (t.status === 'doing') throw new Error('Stop the agent first.'); B().tasks = B().tasks.filter(x => x !== t); saveB(); };
exports.first = id => { // to the top of the queue: at least as urgent as the current first one, and before it
  const t = task(id), l = B().tasks, top = queue(t.floor)[0]; if (top && top !== t && rank(top) < rank(t)) { t.prio = top.prio; note(t, 'edited', 'priority ' + t.prio); } l.splice(l.indexOf(t), 1); l.unshift(t); saveB();
};
exports.again = id => { const t = task(id); if (t.status === 'doing') throw new Error('An agent is on it.'); t.status = 'todo'; t.why = ''; t.feedback = ''; note(t, 'again'); saveB(); };
exports.back = (id, text) => { // not good yet: the same agent gets your words and continues its own conversation
  const t = task(id); if (!['check', 'failed'].includes(t.status)) throw new Error('Only a task you are checking can be sent back.'); text = String(text || '').trim(); if (!text) throw new Error('Say what is still wrong, so the agent knows what to fix.');
  t.status = 'todo'; t.why = ''; t.feedback = cut(text, 3000); t.rounds = (t.rounds || 0) + 1; note(t, 'sent back', text); const l = B().tasks; l.splice(l.indexOf(t), 1); l.unshift(t); saveB();
};
exports.done = id => {
  const t = task(id); if (t.status !== 'check') throw new Error('This task isn’t waiting for a check.'); t.status = 'done'; t.closed = Date.now(); note(t, 'done');
  const old = B().tasks.filter(x => x.floor === t.floor && x.status === 'done'); if (old.length > 200) { const gone = new Set(old.slice(0, old.length - 200)); B().tasks = B().tasks.filter(x => !gone.has(x)); } saveB(); // keep history small
};
// The next version (next.js): a task whose work is in it no longer holds up others, and it is done when it goes out.
exports.ready = (agent, on) => { let c = false; for (const t of B().tasks) if (t.agent === agent && t.status === 'check' && !!t.ready !== on) { t.ready = on; c = true; note(t, on ? 'in the next version' : 'left out'); } if (c) saveB(); };
exports.shipped = agents => { for (const t of B().tasks.filter(t => agents.includes(t.agent) && t.status === 'check')) { exports.done(t.id); note(t, 'deployed'); } saveB(); };
exports.auto = (floor, on) => { B().auto[floor] = !!on; fails[floor] = 0; saveB(); };
const TAIL = '\n\nWhen you finish, answer with a short summary in plain words: what you changed, how you tested it, and what I should check. Don\'t push, publish or deploy anything unless the task says so. Never call the work live or in production: say on which branch it is and whether it is committed.';
const PLAIN = '\n\nWhen you finish, answer for a project manager who doesn\'t read code. First sentence: what is new or better for the people who use this project. Then, in at most four more short sentences: how you tested it, and what is still missing or uncertain, if anything. Your folder is collected and put together with the others\' work when you stop, so don\'t push, merge, deploy or switch branches, and don\'t talk about git.' + require('./results').ASK;
const BACK = s => `I checked your work on this task and it isn't finished yet. Here is what I want changed:\n\n${s}\n\nFix this, test it again, then answer with a short summary of what you changed this time.`;
const CHECKS = s => `\n\nThe task is done only when all of this is true:\n${s}`, CHECKED = '\n\nIn your summary, go through these checks one by one and say for each whether it is met, and how you know.';
exports.prompt = (t, resume) => resume ? BACK(t.feedback) + (t.done ? CHECKS(t.done) + CHECKED : '')
  : t.text + (t.feedback ? `\n\nAn earlier try was sent back with this feedback:\n${t.feedback}` : '') + (t.done ? CHECKS(t.done) : '') + (F.collected?.(t.floor) ? PLAIN : TAIL) + (t.done ? CHECKED : '');
exports.start = async id => {
  const t = task(id); if (t.status !== 'todo') throw new Error('This task isn’t in the to-do column.'); const b = blocker(t); if (b) throw new Error(`This task waits for #${b.n || '?'} to be done first.`);
  const resume = !!(t.feedback && t.agent); t.status = 'doing'; t.started = Date.now(); t.why = ''; note(t, resume ? 'continued' : 'started'); saveB();
  try {
    t.ready = false; t.agent = await F.launch({ floor: t.floor, text: exports.prompt(t, resume), mode: t.mode, model: t.model, effort: t.effort, files: resume ? [] : t.files, title: t.text, id: resume ? t.agent : undefined, done: r => {
      const halt = t.halt; delete t.halt; // the night shift stopped it, not you
      t.ended = Date.now(); t.feedback = ''; if (r.limited) { t.status = 'todo'; t.why = 'The usage limit was reached.'; note(t, 'paused', t.why); } else if (r.stopped && halt) { t.status = 'todo'; t.why = halt; note(t, 'stopped', halt); } else if (r.stopped) { t.status = 'todo'; t.why = 'You stopped it.'; note(t, 'stopped'); if (B().auto[t.floor]) exports.auto(t.floor, false); } else if (r.ok) { t.status = 'check'; t.result = cut(r.text, 1500); t.work = (t.work || 0) + (t.ended - t.started); t.delivered = t.ended; note(t, 'to check'); fails[t.floor] = 0; exports.earn(t.floor, 25, 'tasks'); }
      else { t.status = 'failed'; t.why = cut(r.why, 300); t.misses = (t.misses || 0) + 1; note(t, 'failed', t.why); fails[t.floor] = (fails[t.floor] || 0) + 1; if (fails[t.floor] > 1 && (B().auto[t.floor] || N().active)) { exports.auto(t.floor, false); if (N().active) N().skip = [...(N().skip || []), t.floor]; F.notice(`Two tasks in a row failed on ${F.name(t.floor)}, so its board stopped.`); } } saveB();
    } }); saveB();
  } catch (e) { t.status = 'todo'; t.why = e.message; note(t, 'not started', e.message); saveB(); throw e; }
};
const starting = new Set();
function pickUp() { // a free floor takes its most urgent task that waits for nothing
  if (F.limit()) return; const n = N(), floors = new Set(B().tasks.filter(t => t.status === 'todo').map(t => t.floor));
  for (const f of floors) { const night = n.active && n.work === 'board' && n.floors.includes(f) && !n.skip?.includes(f); if (!(B().auto[f] || night) || starting.has(f) || F.busy(f) || B().tasks.some(t => t.floor === f && t.status === 'doing')) continue; const t = nextUp(f); if (!t) continue; starting.add(f); if (night && !B().auto[f]) t.mode = n.mode; exports.start(t.id).catch(e => { exports.auto(f, false); if (N().active) n.skip = [...(N().skip || []), f]; F.notice(`${F.name(f)}: ${e.message}`); }).finally(() => starting.delete(f)); }
}
const DAY = 864e5;
function stats(l, now = Date.now()) { // the floor's workload, from the board alone: no tokens
  const open = l.filter(t => t.status !== 'done'), todo = l.filter(t => t.status === 'todo'), waiting = l.filter(t => t.status === 'check'), delivered = l.filter(t => t.delivered || (['check', 'done'].includes(t.status) && t.ended));
  const day0 = new Date(now).setHours(0, 0, 0, 0), week = Array.from({ length: 7 }, (_, i) => { const a = day0 - (6 - i) * DAY; return { day: a, n: delivered.filter(t => { const x = t.delivered || t.ended; return x >= a && x < a + DAY; }).length }; });
  const timed = delivered.filter(t => t.work || (t.started && t.ended)).slice(-20), avg = timed.length ? Math.round(timed.reduce((s, t) => s + (t.work || t.ended - t.started), 0) / timed.length) : 0;
  const closed = l.filter(t => t.status === 'done').slice(-30), first = closed.length ? Math.round(closed.filter(t => !t.rounds && !t.misses).length / closed.length * 100) : null;
  const oldest = todo.reduce((m, t) => Math.min(m, t.at || now), now), checkOld = waiting.reduce((m, t) => Math.min(m, t.ended || now), now);
  const kinds = {}; for (const t of open) kinds[t.kind || 'feature'] = (kinds[t.kind || 'feature'] || 0) + 1;
  return { open: open.length, todo: todo.length, blocked: todo.filter(blocker).length, urgent: todo.filter(t => rank(t) < 2).length, doing: l.filter(t => t.status === 'doing').length, check: waiting.length, failed: l.filter(t => t.status === 'failed').length, week, avg, first, oldest: todo.length ? now - oldest : 0, checkWait: waiting.length ? now - checkOld : 0, kinds, goals: goals(l, now) };
}
function goals(l, now) { // how far each goal is: open ones, and the ones finished this week so you see them land
  const m = new Map(); for (const t of l) if (t.goal) { const g = m.get(t.goal) || { name: t.goal, total: 0, done: 0, doing: 0, check: 0, last: 0 }; g.total++; if (t.status === 'done') { g.done++; g.last = Math.max(g.last, t.closed || t.ended || 0); } else if (t.status === 'doing') g.doing++; else if (['check', 'failed'].includes(t.status)) g.check++; m.set(t.goal, g); }
  return [...m.values()].filter(g => g.done < g.total || now - g.last < 7 * DAY).sort((a, b) => (a.done === a.total) - (b.done === b.total) || b.total - b.done - (a.total - a.done)).slice(0, 12);
}
exports.board = floor => {
  const l = B().tasks.filter(t => t.floor === floor), q = queue(floor), old = l.filter(t => t.status === 'done').slice(-10), view = t => ({ ...t, waits: blocker(t) ? { id: t.after, n: blocker(t).n || 0 } : null });
  return { auto: !!B().auto[floor], kinds: KINDS, prios: PRIOS, next: nextUp(floor)?.id || null, stats: stats(l), tasks: [...q, ...l.filter(t => !['todo', 'done'].includes(t.status)), ...old].map(view) };
};
exports.counts = floor => { const c = { todo: 0, doing: 0, check: 0, failed: 0 }; for (const t of B().tasks) if (t.floor === floor && t.status in c) c[t.status]++; return { ...c, auto: !!B().auto[floor] }; };
/* ---------- night shift ---------- */
const N = () => store.get('night', { on: false, start: '23:30', end: '07:00', floors: [], work: 'board', goal: '', mode: 'auto', repeat: false, stop: 'finish', active: false }), saveN = () => store.save('night'), T = /^([01]\d|2[0-3]):[0-5]\d$/;
// When the night is over, what happens to the work still running:
//   finish: no new task or boost round starts, the ones running may finish, for at most GRACE; then they are stopped.
//   now:    they are stopped at the end time. Stopping it yourself ("End it now") always stops them at once.
// A stopped task goes back to the to-do column with the reason, and its changes so far wait at the review desk.
const STOPS = exports.STOPS = ['finish', 'now'], GRACE = exports.GRACE = 30 * 60e3;
function halt(t, why) { if (t.status !== 'doing') return; t.halt = why; try { F.stop?.(t.agent); } catch { } }
function drainNow(why) { // the extra time is over: stop whatever is still running from the night
  const n = N(), d = n.drain; if (!d) return; n.drain = null; saveN();
  for (const id of d.tasks || []) { const t = B().tasks.find(x => x.id === id); if (t) halt(t, why); } saveB();
  for (const a of d.agents || []) try { F.stop?.(a); } catch { }
}
const near = (hm, now, dir) => { const d = new Date(now), [h, m] = hm.split(':'); d.setHours(+h, +m, 0, 0); if (dir < 0 && +d > now) d.setDate(d.getDate() - 1); if (dir > 0 && +d <= now) d.setDate(d.getDate() + 1); return +d; };
exports.plan = p => {
  if (!T.test(p.start) || !T.test(p.end) || p.start === p.end) throw new Error('Choose a start and an end time.'); if (!Array.isArray(p.floors) || !p.floors.length || p.floors.length > 8) throw new Error('Choose between 1 and 8 projects.'); if (!['board', 'goal'].includes(p.work) || !MODES.includes(p.mode)) throw new Error('Choose what the night shift does.'); if (p.work === 'goal' && !String(p.goal || '').trim()) throw new Error('Write the goal.');
  const stop = p.stop == null || p.stop === '' ? 'finish' : p.stop; if (!STOPS.includes(stop)) throw new Error('Choose what happens to work still running at the end.');
  if (N().active) throw new Error('The night shift is running. Stop it first.'); Object.assign(N(), { on: true, start: p.start, end: p.end, floors: p.floors.map(String), work: p.work, goal: cut(p.goal, 4000), mode: p.mode, repeat: !!p.repeat, stop, last: 0 }); saveN();
};
exports.cancel = () => { const n = N(); if (n.active) finish('You stopped it.', true); else drainNow('You stopped the night shift.'); n.on = false; saveN(); };
function begin(now) {
  const n = N(); Object.assign(n, { active: true, began: now, ends: near(n.end, now, 1), last: near(n.start, now, -1), skip: [], tokens: F.tokens() }); saveN(); awake(true); F.notice('The night shift has started.');
  if (n.work === 'goal') for (const f of n.floors) try { F.boost({ floor: f, text: n.goal, mode: n.mode, until: 'night', resume: true }); } catch (e) { F.notice(`${F.name(f)}: ${e.message}`); }
}
function finish(why, hard, now = Date.now()) {
  const n = N(), soft = !hard && n.stop !== 'now'; n.active = false; if (!n.repeat) n.on = false; awake(false);
  const boosts = [], agents = []; for (const f of n.floors) { const b = F.boostOf(f); if (b && b.at >= n.began - 5000) { boosts.push({ floor: f, name: F.name(f), rounds: b.round, why: b.state === 'ended' ? b.why : 'The night was over.', agent: b.id }); if (b.state !== 'ended') { const a = F.unboost(f, soft); if (a) agents.push(a); } } }
  const doing = B().tasks.filter(t => n.floors.includes(t.floor) && t.status === 'doing');
  if (soft && (doing.length || agents.length)) { n.drain = { until: now + GRACE, tasks: doing.map(t => t.id), agents }; F.notice(`${doing.length + agents.length} agent${doing.length + agents.length > 1 ? 's are' : ' is'} still working. They may finish, for at most ${GRACE / 60e3} minutes.`); }
  else for (const t of doing) halt(t, why === 'You stopped it.' ? 'You stopped the night shift.' : 'The night shift was over.');
  const running = doing.map(t => ({ floor: t.floor, name: F.name(t.floor), text: cut(t.text, 160), agent: t.agent, stopped: !soft }));
  const l = B().tasks.filter(t => n.floors.includes(t.floor) && (t.ended || 0) >= n.began), r = { id: crypto.randomUUID(), from: n.began, to: now, why, stop: soft ? 'finish' : 'now', running, boosts, tokens: Math.max(0, F.tokens() - (n.tokens || 0)), done: l.filter(t => t.status === 'check' || t.status === 'done').map(t => ({ floor: t.floor, name: F.name(t.floor), text: cut(t.text, 160), result: cut(t.result, 700), agent: t.agent })), failed: l.filter(t => t.status === 'failed').map(t => ({ floor: t.floor, name: F.name(t.floor), text: cut(t.text, 160), why: t.why })), left: B().tasks.filter(t => n.floors.includes(t.floor) && t.status === 'todo').length, reviews: review.since(n.began).map(x => ({ id: x.id, floor: x.floor, name: F.name(x.floor), title: cut(x.title, 100), files: x.files, add: x.add, del: x.del })) };
  const rs = store.get('nights', []); rs.unshift(r); rs.length = Math.min(rs.length, 30); store.save('nights'); saveN(); exports.earn(n.floors[0], 50, 'nights'); F.notice('The night shift is over. Your report is ready in the CEO office.');
}
let pc = null; function awake(on) { // Windows only: ask the PC not to fall asleep while the shift runs
  if (!on) { pc?.kill(); pc = null; return; } if (process.platform !== 'win32' || pc || F.awake === false) return;
  const cmd = `$k=Add-Type -PassThru -Name P -Namespace AF -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'; while(Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue){[void]$k::SetThreadExecutionState([uint32]2147483649); Start-Sleep 40}`; // stops by itself when the factory does
  pc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(cmd, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'ignore' }); pc.on('error', () => { pc = null; }); pc.on('exit', () => { pc = null; });
}
process.on('exit', () => pc?.kill());
exports.tick = now => {
  const n = N(); if (n.drain && now >= n.drain.until) drainNow(`The night shift was over and its ${GRACE / 60e3} minutes of extra time ran out.`);
  if (n.on && !n.active) { const s = near(n.start, now, -1); if (s !== n.last && now < near(n.end, s, 1)) begin(now); }
  if (n.active) { if (!pc) awake(true); const idle = n.floors.every(f => { const b = F.boostOf(f); return !F.busy(f) && (n.work === 'goal' ? !b || b.state === 'ended' : n.skip?.includes(f) || !nextUp(f)); }); if (now >= n.ends) finish('The night was over.', false, now); else if (idle && now - n.began > 15e3) { if ((n.quiet ||= now) < now - 10e3) { n.quiet = 0; finish('All the work was finished.', false, now); } } else n.quiet = 0; }
  pickUp();
};
exports.leave = floor => { if (B().auto[floor]) exports.auto(floor, false); const n = N(); if (n.active || !n.floors?.includes(floor)) return; n.floors = n.floors.filter(f => f !== floor); if (!n.floors.length) n.on = false; saveN(); }; // a removed floor starts nothing by itself
exports.night = () => { const { tokens, skip, quiet, last, drain, ...n } = N(), r = store.get('nights', [])[0]; return { ...n, stop: n.stop || 'finish', draining: drain?.until || 0, report: r ? { id: r.id, to: r.to } : null }; };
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
