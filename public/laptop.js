// An agent's laptop: the conversation in readable form, its requests, and the box to send more work.
import { STATUS } from './art.js';
import { neighbour, leaveLaptop, goTo, toast } from './game.js';
import { order, canOrder, onArmed } from './orders.js';
import { markdown, copyButton, plain } from './md.js';
import { compose, MODES } from './compose.js';
import { say, hush, speaking, canSpeak } from './voice.js';
import { nameOf } from './names.js';
import { helpers, fileButtons } from './goals.js';
import { leaving } from './office.js';
import { sure, diffView } from './panels.js';
import { placeColor } from './ship.js';
const $ = id => document.getElementById(id), el = (t, c, s) => { const e = document.createElement(t); if (c) e.className = c; if (s != null) e.textContent = s; return e; };
let id = null, seen = new Map(), busy = false, again = false, data = null, aloud = false, spokeAt = 0, askedAt = 0, used = '', steps = false;
export const laptopAgent = () => id, laptopData = () => data;
const box = compose($('l-text'), { floor: () => data?.floor, box: $('laptop').querySelector('.screen'), spoken: () => { aloud = true; } }), mode = el('select'); mode.append(...MODES.map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; })); mode.setAttribute('aria-label', 'Permissions'); const tellMode = () => { mode.title = MODES.find(m => m[0] === mode.value)[2]; }; mode.onchange = () => { tellMode(); hint(mode.title); }; tellMode(); box.el.querySelector('.tools').prepend(mode); $('l-box').append(box.el);
let ready = null; export const draft = (a, text) => { ready = { a, text }; }; // words the manager proposed: they wait in the box until you send them
export function openLaptop(a) {
  if (id === a) return; hush(); aloud = false; id = a; data = null; used = ''; $('l-text').value = ''; box.reset(); hint(''); $('l-ask').hidden = true; $('l-ask').dataset.id = ''; seen.clear(); $('l-feed').replaceChildren(); $('l-side').replaceChildren(); $('l-place').hidden = true; $('l-queue').hidden = true; $('l-title').textContent = 'Opening…'; $('l-now').textContent = ''; $('l-status').textContent = '';
  if (ready?.a === a) $('l-text').value = ready.text; ready = null; if (!$('laptop').open) $('laptop').showModal(); $('laptop').focus(); refreshLaptop();
}
export function closeLaptop() { if (id) hush(); id = null; if ($('laptop').open) $('laptop').close(); }
$('laptop').addEventListener('close', () => { if (id) leaveLaptop(); });
$('laptop').addEventListener('mousedown', e => { if (e.target === $('laptop')) leaveLaptop(); });
$('l-close').onclick = () => leaveLaptop(); $('l-prev').onclick = () => neighbour(id, -1); $('l-next').onclick = () => neighbour(id, 1);
const feed = $('l-feed'), atEnd = () => feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40;
feed.addEventListener('scroll', () => $('l-bottom').hidden = atEnd());
$('l-bottom').onclick = () => { feed.scrollTop = feed.scrollHeight; };
export async function refreshLaptop() {
  if (!id) return; if (busy) { again = true; return; } busy = true; const want = id;
  try {
    const r = await fetch('/agent?id=' + encodeURIComponent(want));
    if (want === id) { if (r.ok) draw(await r.json()); else { $('l-place').hidden = true; $('l-status').textContent = 'Gone'; $('l-now').textContent = 'This agent left the building.'; if (!data) $('l-title').textContent = 'Agent'; data = null; controls(); } }
  } catch { } busy = false; if (again || want !== id) { again = false; refreshLaptop(); }
}
const hint = (s, bad) => { $('l-hint').textContent = s; $('l-hint').className = bad ? 'bad' : ''; };
async function send(what, body) { try { const r = await order(what, body); hint(''); return r; } catch (e) { hint(e.message, true); return null; } finally { refreshLaptop(); } }
const rest = d => ['done', 'asleep'].includes(d.status);
function controls() { // what you can do with this agent right now
  const d = data; if (!d) { $('l-text').disabled = $('l-send').disabled = box.disabled = mode.disabled = true; $('l-stop').hidden = true; return; } const can = canOrder() && !d.chat && !d.sub && (rest(d) || d.here), wait = can && !rest(d);
  $('l-text').disabled = $('l-send').disabled = box.disabled = mode.disabled = !can; $('l-stop').hidden = !(canOrder() && d.here); $('l-form').hidden = !!d.ask; $('l-box').hidden = !can; $('l-send').textContent = wait ? 'Send next' : 'Send';
  $('l-text').placeholder = d.chat ? 'Write to this one in its Claude chat' : d.sub ? 'Helpers only listen to the agent that sent them' : !canOrder() ? 'Watching only. Open the factory with start to give orders' : wait ? 'Write now. It gets this when it finishes its turn' : can ? `Message ${nameOf(d)}. Type / for commands, @ for files` : 'This one works in a terminal. You can write when it finishes its turn';
  if (!$('l-hint').classList.contains('bad') && $('l-hint').textContent !== mode.title) hint(can && !d.fromHere && rest(d) ? 'If this session is still open in a terminal, close it there first. Otherwise the two can overwrite each other.' : '');
}
onArmed(controls);
async function submit(text, m, own = true) { // the box is empty as soon as you send; your words come back only if sending failed
  const want = id, ta = $('l-text'), words = ta.value, spoken = box.spoken; let r = null, back = () => { }; if (own && !text.trim() && !box.has()) return; $('l-send').disabled = true; if (own) ta.value = '';
  try { const o = await box.get(); if (own) back = box.hold(); else o.files = []; r = await send('message', { id: want, text, mode: m, ...o }); } catch (e) { hint(e.message, true); }
  if (!r && own) { if (want === id) { if (!ta.value) ta.value = words; back(); } else { draft(want, words); toast('Your message wasn’t sent. It is still in the box of that agent.'); } }
  controls(); if (r && want === id) { if (spoken) { aloud = true; askedAt = Date.now() - 1500; } feed.scrollTop = feed.scrollHeight; }
}
$('l-form').onsubmit = e => { e.preventDefault(); submit($('l-text').value, mode.value); };
$('l-text').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('l-form').requestSubmit(); } };
$('l-stop').onclick = () => send('stop', { id });
function ask(q, d = {}) { // the request your click answers; drawn once per request, so it can't change under your mouse
  const box = $('l-ask'); if (!q) { box.hidden = true; box.dataset.id = ''; return; }
  const tag = q.id + canOrder(); if (box.dataset.id === tag) return; box.dataset.id = tag; box.hidden = false;
  const parts = [el('h3', '', q.questions ? 'I have a question' : `May I use ${q.tool}? ${q.label}`)], picks = {}; if (q.detail) parts.push(q.tool === 'ExitPlanMode' ? markdown(q.detail) : el('pre', '', q.detail));
  if (q.questions) q.questions.forEach((x, n) => { const f = el('fieldset'); f.append(el('legend', '', x.question)); (x.options || []).forEach(o => { const l = el('label'), i = el('input'); i.type = x.multiSelect ? 'checkbox' : 'radio'; i.name = 'q' + n; i.value = o.label; l.append(i, o.label + (o.description ? ': ' + o.description : '')); f.append(l); }); parts.push(f); });
  if (!canOrder()) parts.push(el('p', '', 'Answer it in Claude Code. This window is only watching.'));
  else {
    const row = el('div', 'row'), yes = el('button', 'yes', q.questions ? 'Send answer' : 'Approve'), always = q.always && !q.questions ? el('button', '', 'Always allow') : null, no = el('button', '', q.questions ? 'Skip question' : 'Refuse'), why = el('textarea'); why.rows = 1; why.placeholder = 'If you refuse, you can say what to do instead'; why.setAttribute('aria-label', 'Reason for refusing');
    const all = [yes, always, no].filter(Boolean), lock = v => all.forEach(b => b.disabled = v); lock(true); setTimeout(() => lock(false), 500); // no accidental click on a request that just appeared
    yes.onclick = () => {
      if (q.questions) for (const [n, x] of q.questions.entries()) { const v = [...box.querySelectorAll(`input[name=q${n}]:checked`)].map(i => i.value); if (!v.length) { box.querySelector(`input[name=q${n}]`)?.focus(); return; } picks[x.question] = v.join(', '); }
      lock(true); send('decide', { request: q.id, allow: true, answers: q.questions ? picks : undefined });
    };
    if (always) always.onclick = () => { lock(true); send('decide', { request: q.id, allow: true, always: true }); };
    no.onclick = () => { lock(true); send('decide', { request: q.id, allow: false, message: why.value.trim() ? 'The user refused this step and said: ' + why.value.trim() : '' }); };
    // Full access right where you are asked: approves this request and every next one of this agent (for a helper, its main agent).
    const owner = d.sub ? d.parent : id, full = q.tool !== 'ExitPlanMode' && !d.chat && owner ? sure('Approve and stop asking', `${nameOf(owner)} gets full access: it will never ask you again and can do anything on this computer, also delete files or use the internet. You can take it back on its laptop or at the red button.`, async () => { lock(true); if (await send('access', { scope: 'agent', key: owner, on: true })) toast(`${nameOf(owner)} has full access now.`); else lock(false); }, 'danger') : null;
    if (full) all.push(full);
    row.append(...all); if (!q.questions) parts.push(why); parts.push(row); if (always) parts.push(el('p', 'small', '“Always allow” approves this now and stops asking for: ' + q.always)); why.style.marginBottom = '10px';
  }
  box.replaceChildren(...parts);
}
const span = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm ' + s % 60 + 's' : Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm'; };
function now() {
  if (!data) return; const d = data, live = d.status === 'working' || d.status === 'waiting', t = $('l-now'); $('l-now').hidden = rest(d); t.replaceChildren(plain(d.doing) + ' ');
  if (live || d.status === 'thinking') t.append(el('span', '', 'for ' + span(Date.now() - d.since)));
  if (d.status === 'waiting' && !d.ask) t.append(el('span', '', d.chat ? '. Answer it in your Claude chat.' : '. Answer it in the Claude Code window.'));
  else if (d.status === 'working' && d.cls === 'run' && Date.now() - d.since > 30e3) t.append(el('span', '', '. Still running, or waiting for your approval in Claude Code.'));
}
setInterval(now, 1000);
/* ---------- the conversation ---------- */
const clock = ts => el('time', '', new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }));
function step(e) {
  const b = el('div', 'step'); b.dataset.n = e.n; const head = [el('span', 'mark ' + e.state, { run: '▸', ok: '✓', fail: '✗' }[e.state]), e.text + ' ']; if (e.ms > 1500) head.push(el('small', '', span(e.ms)));
  if (e.body || e.out) { const d = el('details'), s = el('summary'); s.append(...head); d.append(s); if (e.body) d.append(diffView(e.body)); if (e.out) d.append(el('pre', '', e.out)); b.append(d); } else b.append(...head); return b;
}
const KIND = { edit: ['edit', 'edits'], read: ['file read', 'files read'], run: ['command', 'commands'], web: ['web search', 'web searches'], agent: ['helper', 'helpers'], plan: ['plan update', 'plan updates'], ask: ['question', 'questions'], other: ['other step', 'other steps'] };
function group(l) { // several steps, folded into one line
  const d = el('details', 'steps'), c = {}, fails = l.filter(e => e.state === 'fail').length, live = l.find(e => e.state === 'run'); for (const e of l) c[e.cls || 'other'] = (c[e.cls || 'other'] || 0) + 1; const s = el('summary', '', Object.entries(c).map(([k, n]) => `${n} ${(KIND[k] || KIND.other)[n > 1 ? 1 : 0]}`).join(', '));
  if (fails) s.append(el('span', 'fail', ` ${fails} failed`)); if (live) s.append(el('span', 'run', ' now: ' + live.text)); d.append(s, ...l.map(step)); d.open = steps; return d;
}
const TAIL = /\n\nWhen you finish, answer with a short summary in plain words[\s\S]*$/, FILES = /\n\nAttached files \(read them first\):\n((?:- .+(?:\n|$))+)\s*$/;
function words(e, last) {
  const r = el('article', e.kind + (last ? ' last' : '')), top = el('header', '', e.kind === 'prompt' ? 'You' : e.kind === 'note' ? 'Note' : nameOf(data)); top.append(clock(e.ts)); r.append(top);
  if (e.kind === 'say') { r.append(markdown(e.text.replace(/^[\s>*-]*`?\**RESULT\**:\**\s*/gm, 'Your file: '))); if (last || e.text.length > 400) top.append(copyButton(() => e.text)); if (last && canSpeak) { const b = el('button', 'copy', 'Read aloud'); b.type = 'button'; b.onclick = () => { if (speaking()) { hush(); b.textContent = 'Read aloud'; } else { b.textContent = 'Stop reading'; say(e.text, () => b.textContent = 'Read aloud'); } }; top.append(b); } return r; }
  const m = FILES.exec(e.text), t = el('p', '', (m ? e.text.slice(0, m.index) : e.text).replace(TAIL, '')); r.append(t); if (m) { const c = el('div', 'tray'); for (const f of m[1].trim().split('\n')) c.append(el('span', 'chip', f.slice(2).split(/[\\/]/).pop())); r.append(c); } if (e.text.length > 1500) { t.className = 'long'; const b = el('button', 'copy', 'Show all'); b.type = 'button'; b.onclick = () => { t.classList.toggle('long'); b.textContent = t.className ? 'Show all' : 'Show less'; }; r.append(b); } return r;
}
function blocks(ev, over) {
  const out = []; let g = null; ev.forEach((e, i) => {
    if (e.kind === 'tool') { if (!g) out.push(g = { k: 'g' + e.n, l: [] }); g.l.push(e); return; } g = null; const next = ev[i + 1]; out.push({ k: 'e' + e.n, e, last: e.kind === 'say' && (next ? next.kind === 'prompt' : over) });
  }); return out;
}
function draw(d) {
  const first = !data, stick = first || atEnd(), was = data; data = d; const [name, color] = STATUS[d.status], title = `${nameOf(d)}: ${plain(d.title)}`;
  $('l-title').textContent = title; $('l-title').title = title; $('l-status').textContent = d.place?.label || name; $('l-status').style.setProperty('--c', d.place ? placeColor(d.place) : color); where(d.place, d.floor); now(); ask(d.ask, d); controls();
  const u = JSON.stringify(d.used || {}); if (u !== used) { used = u; box.use(d.used); if (d.used?.mode) { mode.value = d.used.mode; tellMode(); } }
  const bl = blocks(d.events, rest(d)), live = new Set(bl.map(b => b.k)); for (const [k, o] of seen) if (!live.has(k)) { o.node.remove(); seen.delete(k); }
  for (const b of bl) {
    const sig = b.l ? b.l.map(e => e.n + e.state + (e.out || '').length).join() : String(b.last), o = seen.get(b.k); if (o?.sig === sig) continue; const node = b.l ? group(b.l) : words(b.e, b.last);
    if (o) { if (b.l) { node.open = o.node.open; const open = new Set([...o.node.querySelectorAll('.step details[open]')].map(x => x.parentNode.dataset.n)); for (const s of node.querySelectorAll('.step')) if (open.has(s.dataset.n)) s.firstChild.open = true; } o.node.replaceWith(node); } else feed.append(node); seen.set(b.k, { node, sig });
  }
  if (stick) { const end = bl.at(-1), n = first && end?.last && seen.get(end.k)?.node; if (n && n.offsetHeight > feed.clientHeight - 60) feed.scrollTop = n.offsetTop - 10; else feed.scrollTop = feed.scrollHeight; } $('l-bottom').hidden = atEnd(); // a long answer opens at its first line
  if (aloud && askedAt && rest(d)) { const e = d.events.findLast(e => e.kind === 'say'); if (e && e.ts > askedAt && e.ts !== spokeAt) { spokeAt = e.ts; askedAt = 0; aloud = false; say(e.text); } }
  const q = $('l-queue'); q.hidden = !d.queue?.length; q.replaceChildren(...(d.queue || []).map((m, n) => { const r = el('div', 'chip'), x = el('button', '', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Remove this message'); x.onclick = () => send('unqueue', { id, n }); r.append(el('small', '', 'Next: '), el('span', '', plain(m.text).slice(0, 120) + (m.files ? ` (${m.files} files)` : ''))); if (rest(d) && !d.here) { const b = el('button', '', 'Send now'); b.type = 'button'; b.onclick = () => send('sendnow', { id }); r.append(b); } r.append(x); return r; }));
  side(d);
}
let placeSig = ''; function where(p, floor) { // under the title: is this work really in production? From git, not from what the agent says
  const x = $('l-place'), g = JSON.stringify([id, p, floor, canOrder()]); x.hidden = !p || p.code === 'none'; if (g === placeSig) return; placeSig = g; if (!p) return x.replaceChildren(); if (p.code === 'doc') { x.className = 'live'; return x.replaceChildren(el('p', '', 'Done. Saved in ' + p.files[0].folder), fileButtons(id, p.files)); } x.className = p.ask ? 'ask' : p.code; const go = p.code === 'space' ? 'review' : ['next', 'out'].includes(p.code) ? 'manager' : 'manager:code', b = el('button', p.ask ? 'yes' : '', ['next', 'out'].includes(p.code) ? 'See the finished changes' : !p.ask ? 'See the manager' : { dirty: 'Commit it', space: 'Bring it in', local: 'Push or merge it', pushed: 'Merge it' }[p.code] || 'Look at it'); b.type = 'button'; b.onclick = () => goTo(floor, null, go); x.replaceChildren(el('p', '', (p.ask ? 'This work is not in production. ' : '') + p.text), b);
}
let sideSig = ''; const seenHelp = {};
function side(d) {
  const sig = id + canOrder() + JSON.stringify([d.taskList, d.files, d.tools, d.tokens, d.model, d.branch, d.status, d.review, d.used, d.access, d.accessBy, d.helpers, steps]); if (sig === sideSig && $('l-side').firstChild) return; sideSig = sig; const side = [], acts = el('div', 'acts'), B = (t, f, c) => { const b = el('button', c, t); b.type = 'button'; b.onclick = f; acts.append(b); return b; };
  if (d.boss) B('← Back to the manager chat', () => goTo(d.floor, null, 'manager'));
  if (d.life) B('Personality & office interactions', () => goTo(d.floor, null, 'life:employee:' + id));
  if (d.used?.mode === 'plan' && rest(d) && canOrder()) B('Build this plan', () => { mode.value = 'acceptEdits'; submit('The plan is good. Build it now, test your work, and finish with a short summary.', 'acceptEdits', false); }, 'yes');
  if (d.review) B(`See the changes (${d.review.files})`, () => goTo(d.floor, null, 'review:' + d.review.id), d.review.status === 'open' ? 'yes' : '');
  if (canOrder() && !d.sub && !d.chat) {
    if (!d.access) { acts.append(sure('Give full access', 'It will never ask you again.', async () => { if (await send('access', { scope: 'agent', key: id, on: true })) toast(`${nameOf(d)} has full access now.`); }, 'danger')); acts.append(el('p', 'small dim', 'It stops asking and does everything it wants on this computer, also deleting files or using the internet.')); }
    else if (d.accessBy === 'agent') { B('Take full access back', () => send('access', { scope: 'agent', key: id, on: false }), 'live'); acts.append(el('p', 'small dim', 'This agent never asks. You can see what it did under “Red button” in the CEO office.')); } else { B('Full access is on', () => d.accessBy === 'all' ? goTo('#ceo', null, 'access') : goTo(d.floor, null, 'manager'), 'live'); acts.append(el('p', 'small dim', d.accessBy === 'all' ? 'Everyone has it, from the red button.' : 'This whole floor has it, from the manager.')); }
  }
  B(steps ? 'Fold the steps' : 'Show every step', () => { steps = !steps; for (const s of feed.querySelectorAll('.steps')) s.open = steps; sideSig = ''; side_(); });
  if (canOrder() && !d.sub && rest(d)) acts.append(d.boss ? '' : sure('Fire this agent', `Fire ${nameOf(d)}?`, async () => { const me = id, r = await send('fire', { id }); if (r) { leaving.add(me); leaveLaptop(); toast(`${nameOf(me)} packed a box and left. You can rehire them from the CEO office.`); } }));
  side.push(acts);
  if (d.taskList.length) { side.push(el('h3', '', `Tasks, ${d.tasks[0]} of ${d.tasks[1]} done`)); const u = el('ul'); for (const t of d.taskList) u.append(el('li', t.status, ({ completed: '✓ ', in_progress: '▸ ' }[t.status] || '· ') + t.text)); side.push(u); }
  if (d.helpers?.length) { side.push(el('h3', '', `Helpers (${d.helpers.length})`), helpers(d.helpers, seenHelp, 'side' + id)); }
  if (d.files.length) { side.push(el('h3', '', 'Files changed')); const u = el('ul'); for (const [f, n] of d.files) u.append(el('li', '', '· ' + f + (n > 1 ? ` (${n} edits)` : ''))); side.push(u); }
  side.push(el('h3', '', 'About')); const dl = el('dl');
  for (const [k, v] of [['From', d.chat ? 'Claude chat' : 'Claude Code'], ['Started', new Date(d.started).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })], [d.chat ? 'Check-ins' : 'Steps', d.tools], ['Tokens written', d.chat ? '' : d.tokens.toLocaleString('en')], ['Model', d.model.replace(/^claude-/, '')], ['Effort', d.used?.effort], ['Branch', d.branch], ['Helper type', d.role]]) if (v || v === 0) { const x = el('div'); x.append(el('dt', '', k), el('dd', '', v)); dl.append(x); }
  side.push(dl); $('l-side').replaceChildren(...side);
}
const side_ = () => data && side(data);
onArmed(() => { sideSig = ''; side_(); });
