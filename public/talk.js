// The conversation with a floor's manager: what you both said and the work you gave, in one line of time, and one box to
// write in. What waits for you stands above the box; it comes straight from git and the agents, without AI.
// Its answers can carry buttons; each one does exactly what it says, and only when you click it.
import { order, canOrder } from './orders.js';
import { goTo, toast, here } from './game.js';
import { ago, sure, hire, redraw } from './panels.js';
import { markdown } from './md.js';
import { draft } from './laptop.js';
import { act, deployButton } from './next.js';
import { giveGoal, goalCard } from './goals.js';
import { listen, listening, canListen, canSpeak, say as speak, speaking, hush } from './voice.js';
import { compose, kb } from './compose.js';
import { fits, MB } from './attach.js';
const el = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k.filter(x => x != null && x !== '')); return e; };
const button = (label, f, c = '') => { const b = el('button', c, label); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await f(); } catch (e) { toast(e.message); } b.disabled = false; }; return b; };
const ship = (k, what, id, extra) => async () => { const r = await order('ship', { floor: k, what, id, ...extra?.() }); if (r.note) toast(r.note); redraw(); };
function offer(k, o, keep, where) { // one proposal, as a button that shows all it will do
  if (o.what === 'deploy') return keep.next?.tree === o.tree && ['ready', 'untested'].includes(keep.next.state) ? deployButton(k, o) : null; // only while exactly this version waits
  if (o.what === 'include' || o.what === 'leave') return button(o.label, act(k, o.what, { id: o.id }), o.what === 'include' ? '' : 'quiet');
  if (o.what === 'go') return button(o.label, async () => { await order('board_auto', { floor: k, on: true }); toast('Agents take the tasks one after the other.'); }, 'yes');
  if (o.what === 'ask') return el('div', 'offer', el('p', '', o.text), el('div', 'row', ...o.options.map(t => button(t, () => keep.talk?.send(`${o.text}\nMy answer: ${t}`)))));
  if (o.what === 'merge') return sure(o.label, `${o.main ? `Sends ${o.n} commit${o.n === 1 ? '' : 's'} of ${o.name} to GitHub.` : `Puts ${o.n} commit${o.n === 1 ? '' : 's'} of ${o.name} into ${o.into}${o.remote ? ' and sends it to GitHub' : ' on this computer'}.`}${o.remote ? ` If this project publishes itself from ${o.into}, this goes to production.` : ''} The factory doesn’t run the tests first.`, ship(k, 'merge', o.id), 'yes');
  if (o.what === 'push') return button(o.label, ship(k, 'push', o.id));
  if (o.what === 'commit') { const id = where + o.id, i = keep[id] ||= Object.assign(el('input'), { type: 'text', maxLength: 200, value: o.message, placeholder: 'What changed?' }); i.setAttribute('aria-label', 'Commit message'); const s = el('div'); s.dataset.keep = id; return el('div', 'row commit', s, button(o.label, ship(k, 'commit', o.id, () => ({ message: i.value })), 'yes')); }
  const quote = b => el('div', 'offer', el('p', '', o.text), b);
  if (o.what === 'tell') return quote(button(o.label, () => { draft(o.agent, o.text); goTo(k, o.agent); }));
  if (o.what === 'goal') return keep.lead ? quote(button(o.label, () => giveGoal(k, o.text, o.files), 'yes')) : null;
  if (o.what === 'task' && keep.lead) return quote(button(o.label, async () => { await order('task_now', { floor: k, text: o.text, files: o.files }); toast('An agent is starting on it.'); redraw(); }, 'yes'));
  if (o.what === 'task') return quote(button(o.label, async () => { await order('task_add', { floor: k, text: o.text, mode: 'acceptEdits', files: o.files }); toast('On the board. Nothing starts until you say so, or until Automatic is on.'); }));
  if (o.what === 'agent') return quote(button(o.label, () => hire(k, o.text))); if (o.what === 'fix') return button(o.label, () => hire(k, o.text), 'yes');
  return button(o.label, () => o.agent ? goTo(k, o.agent) : goTo(k, null, o.what), o.what === 'open' ? '' : 'yes');
}
const attached = l => l?.length ? el('div', 'tray sent', ...l.map(f => { const pic = f.kind === 'picture', c = el(pic ? 'a' : 'span', 'chip', pic ? Object.assign(el('img'), { src: '/picture?id=' + encodeURIComponent(f.id), alt: '', onerror() { this.remove(); } }) : el('b', 'ext', f.kind === 'pdf' ? 'PDF' : (/\.(\w+)$/.exec(f.name)?.[1] || 'file').toUpperCase().slice(0, 4)), el('span', '', f.name), el('small', '', kb(f.size))); if (pic) Object.assign(c, { href: c.firstChild.src, target: '_blank', rel: 'noopener', title: 'Open ' + f.name }); return c; })) : null;
const LEAD = ['What is going on here?', 'What should we build next?', 'Is everything working?'], ASKS = ['How is the work going?', 'What needs my permission?', 'What should we do next?'];
export const offersOf = (k, o, keep, where) => o.do?.length ? el('div', 'row', ...o.do.map(x => canOrder() || ['open', 'review', 'board'].includes(x.what) ? offer(k, x, keep, where) : null)) : null;
export const factList = (k, l, keep, where) => l.length ? el('ul', 'now', ...l.map(o => el('li', o.kind, el('p', '', o.text), offersOf(k, o, keep, where)))) : null;
export function chatView(p, t, goals, keep, more) { // more: opens the tab with the rest of what waits for you
  const k = p.key, can = canOrder(), v = keep.lead ? keep.next : null, END = 9e15, rank = { failed: 0, stopped: 0, paused: 1, doing: 2, waiting: 3 };
  const when = g => ['ready', 'answered'].includes(g.state) || ['failed', 'stopped'].includes(g.state) && t.log.some(m => m.at > g.ended) ? g.ended : END + rank[g.state] * 1e12 + (g.at - 17e11) / 10; // what is still going on stands at the end
  const items = [...t.log.map(m => ({ at: m.at, m })), ...(goals || []).map(g => ({ at: when(g), g }))].sort((a, b) => a.at - b.at), last = items.at(-1), said = t.log.at(-1);
  const message = m => { const r = el('article', m.me ? 'me' : m.bad ? 'bad' : ''), h = el('header', '', m.me ? 'You' : 'Manager', el('small', '', ago(m.at))); if (!m.me && !m.bad && m === said && canSpeak) { const b = button(speaking() ? 'Stop reading' : 'Read aloud', () => { if (speaking()) { hush(); b.textContent = 'Read aloud'; } else { b.textContent = 'Stop reading'; speak(m.text, () => { b.textContent = 'Read aloud'; }); } }, 'copy'); h.append(b); } r.append(h, m.me ? m.text ? el('p', '', m.text) : null : markdown(m.text)); if (m.files?.length) r.append(attached(m.files)); if (m === said && !m.me) { const o = offersOf(k, m, keep, 'a'); if (o) r.append(o); } return r; };
  if (can && !keep.talk) keep.talk = box(k, keep.lead); if (keep.talk) keep.talk.busy(!!t.busy); const slot = el('div'); slot.dataset.keep = 'talk';
  const log = el('div', 'log', !items.length && !t.busy ? el('div', 'hello', el('p', 'lead', `Hi, I manage ${p.name}.`), el('p', '', can ? keep.lead ? 'Tell me what you want, and I do it. Or ask me anything.' : 'Ask me anything about this floor.' : 'This window can only watch. Open the factory with start to talk to me.'), can ? el('div', 'row', ...(keep.lead ? LEAD : ASKS).map(q => button(q, () => keep.talk.send(q), 'quiet'))) : null) : null,
    ...items.map(x => x.m ? message(x.m) : goalCard(k, x.g, keep, v, x === last)), t.busy ? el('article', 'thinking', el('header', '', 'Manager'), el('p', 'dim', 'One moment, I am looking…')) : null);
  if (keep.talk) { log.ondragover = e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); }; log.ondrop = e => { if (e.dataTransfer.files.length) { e.preventDefault(); keep.talk.files.add(e.dataTransfer.files); } }; }
  log.tabIndex = 0; log.setAttribute('aria-label', 'Conversation'); const mark = items.length + (t.busy ? .5 : 0) + '|' + (last?.g?.state || ''), down = keep.mark !== mark || keep.low !== false, top = keep.top || 0; keep.mark = mark; requestAnimationFrame(() => { log.scrollTop = down ? log.scrollHeight : top; log.onscroll = () => { keep.top = log.scrollTop; keep.low = log.scrollHeight - log.scrollTop - log.clientHeight < 60; }; }); // it follows the newest words, unless you are reading further up
  const need = t.now.filter(o => o.kind === 'ask' && (!keep.lead || o.part === 'answer')), ready = v && ['ready', 'untested'].includes(v.state) && !(last?.g?.state === 'ready' && last.g.where?.piece === 'in'), n = v?.pieces.filter(x => x.state === 'in').length;
  const strip = need.length || ready ? el('div', 'needs', factList(k, need.slice(0, 2), keep, 'n'), need.length > 2 ? button(`See ${need.length - 2} more`, more, 'link') : null, ready ? el('div', 'golive', el('p', '', `${n} finished ${n === 1 ? 'change is' : 'changes are'} ready, but not live yet.`), can ? deployButton(k, v) : null, button('See what', more, 'quiet')) : null) : null;
  return [log, strip, can ? slot : null].filter(Boolean);
}
function box(k, lead) {
  const ta = Object.assign(el('textarea'), { id: 'm-talk', rows: 2, maxLength: 4000, placeholder: lead ? 'Tell me what you want, or ask me anything' : 'Ask me anything about this floor' }), go = el('button', 'yes', 'Send'), mic = el('button', 'mic quiet', '● Dictate'), f = el('form', 'say');
  const c = compose(ta, { floor: () => k, box: f, slash: false, options: false, mic: false, check: fits, most: 10 }); c.clip.className = 'clip quiet'; c.clip.textContent = '+ Attach'; c.clip.title = `Attach pictures, PDFs or documents, up to ${MB} MB each. You can also drop files here or paste a picture.`; c.clip.setAttribute('aria-label', 'Attach files');
  f.append(el('div', 'write', c.el, ta), el('div', 'side', go, c.clip, canListen ? mic : null)); f.files = c; ta.setAttribute('aria-label', 'Message to the manager'); mic.type = 'button'; let stop = null, spoken = false, turn = 0;
  async function send(text, own) { // own: the words in the box; a button sends its own words and leaves yours alone
    text = text.trim(); if (!text && !(own && c.has()) || go.disabled) return; const aloud = spoken, words = ta.value; spoken = false; turn++; stop?.(); hush(); f.busy(true); let files = [], back = () => { };
    if (own) { ta.value = ''; try { ({ files } = await c.get()); } catch (e) { toast(e.message + ' Remove it to send.'); if (!ta.value) ta.value = words; f.busy(false); return; } back = c.hold(); }
    const done = order('talk', { floor: k, text, files }); setTimeout(redraw, 250);
    try { await done; await redraw(); if (here() !== k || !f.isConnected) toast('The manager answered. Click the manager to read it.'); else if (aloud) { const a = [...document.querySelectorAll('#p-body .log article:not(.me) .md')].pop(); if (a) speak(a.textContent); } } catch (e) { toast(e.message); if (own && !ta.value) ta.value = words; back(); f.busy(false); } // only what wasn't sent comes back
  }
  f.send = send; f.busy = on => { go.disabled = on; go.textContent = on ? 'Thinking…' : 'Send'; };
  f.onsubmit = e => { e.preventDefault(); send(ta.value, true); }; ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); f.requestSubmit(); } }; ta.oninput = () => { spoken = false; };
  mic.onclick = () => { if (stop) return stop(); if (listening()) return; mic.classList.add('on'); mic.textContent = '■ Stop'; const mine = turn; stop = listen({ long: true, text: s => { if (mine === turn) ta.value = s; }, done: (s, bad) => { stop = null; mic.classList.remove('on'); mic.textContent = '● Dictate'; if (mine !== turn) return; if (s) { ta.value = s; spoken = true; } else if (bad) toast(bad); ta.focus(); } }); };
  return f;
}
