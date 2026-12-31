// The conversation with a floor's manager. What it says on top comes straight from git and the agents, without AI.
// Its answers can carry buttons; each one does exactly what it says, and only when you click it.
import { order, canOrder } from './orders.js';
import { goTo, toast, here } from './game.js';
import { ago, sure, hire, redraw } from './panels.js';
import { markdown } from './md.js';
import { draft } from './laptop.js';
import { act, deployButton } from './next.js';
import { listen, listening, canListen, canSpeak, say as speak, speaking, hush } from './voice.js';
const el = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k.filter(x => x != null && x !== '')); return e; };
const button = (label, f, c = '') => { const b = el('button', c, label); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await f(); } catch (e) { toast(e.message); } b.disabled = false; }; return b; };
const ship = (k, what, id, extra) => async () => { const r = await order('ship', { floor: k, what, id, ...extra?.() }); if (r.note) toast(r.note); redraw(); };
function offer(k, o, keep, where) { // one proposal, as a button that shows all it will do
  if (o.what === 'deploy') return keep.next?.tree === o.tree && ['ready', 'untested'].includes(keep.next.state) ? deployButton(k, o) : null; // only while exactly this version waits if (o.what === 'include' || o.what === 'leave') return button(o.label, act(k, o.what, { id: o.id }), o.what === 'include' ? 'yes' : 'quiet');
  if (o.what === 'go') return button(o.label, async () => { await order('board_auto', { floor: k, on: true }); toast('Agents take the tasks one after the other.'); }, 'yes');
  if (o.what === 'ask') return el('div', 'offer', el('p', '', o.text), el('div', 'row', ...o.options.map(t => button(t, () => keep.talk?.send(`${o.text}\nMy answer: ${t}`)))));
  if (o.what === 'merge') return sure(o.label, `${o.main ? `Sends ${o.n} commit${o.n === 1 ? '' : 's'} of ${o.name} to GitHub.` : `Puts ${o.n} commit${o.n === 1 ? '' : 's'} of ${o.name} into ${o.into}${o.remote ? ' and sends it to GitHub' : ' on this computer'}.`}${o.remote ? ` If this project publishes itself from ${o.into}, this goes to production.` : ''} The factory doesn’t run the tests first.`, ship(k, 'merge', o.id), 'yes');
  if (o.what === 'push') return button(o.label, ship(k, 'push', o.id));
  if (o.what === 'commit') { const id = where + o.id, i = keep[id] ||= Object.assign(el('input'), { type: 'text', maxLength: 200, value: o.message, placeholder: 'What changed?' }); i.setAttribute('aria-label', 'Commit message'); const s = el('div'); s.dataset.keep = id; return el('div', 'row commit', s, button(o.label, ship(k, 'commit', o.id, () => ({ message: i.value })), 'yes')); }
  const quote = b => el('div', 'offer', el('p', '', o.text), b);
  if (o.what === 'tell') return quote(button(o.label, () => { draft(o.agent, o.text); goTo(k, o.agent); }));
  if (o.what === 'task' && keep.lead) return quote(button(o.label, async () => { await order('task_now', { floor: k, text: o.text }); toast('An agent is starting on it.'); redraw(); }, 'yes'));
  if (o.what === 'task') return quote(button(o.label, async () => { await order('task_add', { floor: k, text: o.text, mode: 'acceptEdits' }); toast('On the board. Nothing starts until you say so, or until Automatic is on.'); }));
  if (o.what === 'agent') return quote(button(o.label, () => hire(k, o.text))); if (o.what === 'fix') return button(o.label, () => hire(k, o.text), 'yes');
  return button(o.label, () => o.agent ? goTo(k, o.agent) : goTo(k, null, o.what), o.what === 'open' ? '' : 'yes');
}
const LEAD = ['How is the work going?', 'What should we build next?', 'Is everything working?'], ASKS = ['How is the work going?', 'What needs my permission?', 'What should we do next?'];
export function talkView(p, t, keep) {
  const k = p.key, can = canOrder(), top = t.now.slice(0, 8), more = t.now.length - top.length, offers = (o, where) => o.do?.length ? el('div', 'row', ...o.do.map(x => can || ['open', 'review', 'board'].includes(x.what) ? offer(k, x, keep, where) : null)) : null;
  const now = el('ul', 'now', ...top.map(o => el('li', o.kind, el('p', '', o.text), offers(o, 'n'))), more > 0 ? el('li', 'dim', el('p', '', `And ${more} more. Ask me about them.`)) : null), last = t.log.length - 1;
  const log = el('div', 'log', ...t.log.map((m, i) => { const r = el('article', m.me ? 'me' : m.bad ? 'bad' : ''), h = el('header', '', m.me ? 'You' : 'Manager', el('small', '', ago(m.at))); if (!m.me && !m.bad && i === last && canSpeak) { const b = button(speaking() ? 'Stop reading' : 'Read aloud', () => { if (speaking()) { hush(); b.textContent = 'Read aloud'; } else { b.textContent = 'Stop reading'; speak(m.text, () => { b.textContent = 'Read aloud'; }); } }, 'copy'); h.append(b); } r.append(h, m.me ? el('p', '', m.text) : markdown(m.text)); if (i === last && !m.me) { const o = offers(m, 'a'); if (o) r.append(o); } return r; }),
    t.busy ? el('article', '', el('p', 'dim', 'Looking at everything on this floor…')) : null); log.tabIndex = 0; log.setAttribute('aria-label', 'Conversation'); log.hidden = !t.log.length && !t.busy; requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  if (can && !keep.talk) keep.talk = box(k, keep.lead); if (keep.talk) keep.talk.busy(!!t.busy); const slot = el('div'); slot.dataset.keep = 'talk';
  return el('div', 'stack talk', now, log, can ? slot : null, can && t.log.length && !t.busy ? button('Clear the conversation', async () => { await order('talk_clear', { floor: k }); redraw(); }, 'link dim') : null);
}
function box(k, lead) {
  const ta = Object.assign(el('textarea'), { id: 'm-talk', rows: 2, maxLength: 4000, placeholder: lead ? 'Tell me what you want, or ask me anything' : 'Ask me anything about this floor' }), go = el('button', 'yes', 'Send'), mic = el('button', 'mic', '● Dictate'), f = el('form', 'stack', el('label', '', 'Talk to me'), el('div', 'write', ta, go), el('div', 'row', canListen ? mic : null, ...(lead ? LEAD : ASKS).map(q => button(q, () => send(q), 'quiet')))); f.querySelector('label').htmlFor = 'm-talk'; mic.type = 'button'; let stop = null, spoken = false;
  async function send(text) {
    text = text.trim(); if (!text || go.disabled) return; const aloud = spoken; spoken = false; stop?.(); hush(); f.busy(true); ta.value = ''; const done = order('talk', { floor: k, text }); setTimeout(redraw, 250);
    try { await done; await redraw(); if (here() !== k || !f.isConnected) toast('The manager answered. Click the manager to read it.'); else if (aloud) { const a = [...document.querySelectorAll('.talk .log article:not(.me) .md')].pop(); if (a) speak(a.textContent); } } catch (e) { toast(e.message); if (!ta.value) ta.value = text; f.busy(false); }
  }
  f.send = send; f.busy = on => { go.disabled = on; go.textContent = on ? 'Thinking…' : 'Send'; for (const b of f.querySelectorAll('button.quiet')) b.disabled = on; };
  f.onsubmit = e => { e.preventDefault(); send(ta.value); }; ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } }; ta.oninput = () => { spoken = false; };
  mic.onclick = () => { if (stop) return stop(); if (listening()) return; mic.classList.add('on'); mic.textContent = '■ Stop'; stop = listen({ long: true, text: s => { ta.value = s; }, done: (s, bad) => { stop = null; mic.classList.remove('on'); mic.textContent = '● Dictate'; if (s) { ta.value = s; spoken = true; } else if (bad) toast(bad); ta.focus(); } }); };
  return f;
}
