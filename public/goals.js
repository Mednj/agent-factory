// The goals you gave the manager: what they are doing about them, who helped, and what came out.
import { order, canOrder } from './orders.js';
import { goTo, toast } from './game.js';
import { ago, sure, redraw } from './panels.js';
import { markdown } from './md.js';
import { deployButton } from './next.js';
import { outcome } from './outcome.js';
const el = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k.filter(x => x != null && x !== '')); return e; };
const button = (label, f, c = '') => { const b = el('button', c, label); b.type = 'button'; b.onclick = async () => { b.disabled = true; try { await f(); redraw(); } catch (e) { toast(e.message); } b.disabled = false; }; return b; };
const STATE = { waiting: ['Waits its turn', '#a9c4e0'], doing: ['Working on it', '#7fb2ff'], paused: ['Paused', '#ffc44d'], ready: ['Done', '#7fd06a'], answered: ['Done', '#7fd06a'], stopped: ['Stopped', '#a39ba8'], failed: ['Problem', '#ff8674'] };
const tokens = n => n > 0 ? `About ${n < 1000 ? n : Math.round(n / 1000) + 'k'} tokens written` : '', first = s => { s = s.replace(/\s+/g, ' ').trim(); return s.length > 180 ? s.slice(0, 179) + '…' : s; };
const act = (id, what) => () => order('goal_do', { id, what });
const fold = (keep, name, title, ...k) => { const d = el('details', '', el('summary', '', title), ...k); d.open = !!keep['open' + name]; d.ontoggle = () => { keep['open' + name] = d.open; }; return d; };
export async function giveGoal(k, text, files) { await order('goal', { floor: k, text, files }); redraw(); }
export function helpers(l, keep, name) { // only there when the manager (or an agent) really sent someone out
  if (!l?.length) return null; const busy = l.filter(h => h.status !== 'done').length;
  return fold(keep, name, `${l.length} helper${l.length > 1 ? 's' : ''}${busy ? `, ${busy} still working` : ''}`, el('ul', 'pieces', ...l.map((h, i) => el('li', '', el('div', '', el('strong', '', h.task), el('p', 'dim', h.status === 'done' ? tokens(h.tokens) : 'Now: ' + h.doing), h.result ? fold(keep, name + h.id, 'What came back', markdown(h.result)) : null)))));
}
// The finished files of a job, to open or to find. The buttons send its number, never a path.
export function fileButtons(agent, l) {
  const can = canOrder(); return el('div', 'files', ...l.map((f, n) => el('div', 'row', el('strong', '', f.name), f.gone ? el('span', 'dim', 'It was moved or deleted.') : can ? button('Open the file', () => order('open_file', { agent, n }), 'yes') : null, can ? button('Show in folder', () => order('open_file', { agent, n, how: 'folder' }), 'quiet') : null)));
}
// One goal in the conversation: what the manager is doing, or in three plain lines what came out: is it done, is it live,
// and what is left for you. v: the finished changes of this floor. last: nothing newer was said, so the button is here.
export function goalCard(k, g, keep, v, last) {
  const [name, color] = STATE[g.state], can = canOrder(), run = g.state === 'doing', over = ['ready', 'answered'].includes(g.state), o = over ? outcome(g, v) : null, b = [];
  if (o?.deploy && can && last) b.push(deployButton(k, v));
  if (can && ['paused', 'stopped', 'failed'].includes(g.state)) b.push(button(g.state === 'paused' ? 'Go on now' : 'Go on', act(g.id, 'go'), 'yes')); if (can && g.state === 'paused') b.push(button('Don’t go on', act(g.id, 'hold'), 'quiet'));
  if (g.agent) b.push(button(run && g.status === 'waiting' ? 'Answer me' : 'Open the work chat', async () => goTo(k, g.agent), run && g.status === 'waiting' ? 'yes' : 'quiet'));
  if (can && run) b.push(sure('Stop', 'Stop working on this? What is done so far is kept.', () => order('stop', { id: g.agent })));
  if (can && ['waiting', 'stopped', 'failed'].includes(g.state)) b.push(button('Forget it', act(g.id, 'remove'), 'quiet'));
  const line = (l, t) => t ? el('p', '', el('strong', '', l + ' '), t) : null, c = el('article', 'goal ' + (o ? o.look : g.state),
    el('header', '', 'Manager', g.started || g.at ? el('small', '', ago(g.ended && !run ? g.ended : g.started || g.at)) : null), el('p', 'about', el('span', 'dim', run ? 'I am working on: ' : 'You asked: '), first(g.text)),
    o ? el('div', 'outcome', el('p', 'what', o.title), line('What you need to do:', o.todo), o.more ? el('p', 'dim', o.more) : null, o.files ? fileButtons(g.agent, g.results) : null) : el('div', 'outcome', el('p', 'what', run ? g.status === 'waiting' ? 'I need your answer' : 'Working on it now' : name),
      run ? el('p', '', (g.doing || 'Thinking…') + (g.steps[1] ? ` (${g.steps[0]} of ${g.steps[1]} steps done)` : '')) : g.state === 'waiting' ? el('p', '', 'I start on it when I finish what I am working on.') : g.why ? el('p', '', g.why + (g.state === 'paused' && g.back > Date.now() ? ` I go on by myself at ${new Date(g.back).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}.` : '')) : null),
    b.length ? el('div', 'row', ...b) : null, over && g.said ? el('div', 'said', markdown(g.said)) : null, helpers(g.helpers, keep, 'help' + g.id));
  c.style.setProperty('--c', o ? LOOK[o.look] : color); if (g.tokens) c.title = tokens(g.tokens) + (g.helpers.length ? ', helpers included' : ''); return c;
}
const LOOK = { live: '#7fd06a', ready: '#ffc44d', busy: '#7fb2ff', bad: '#ff8674', done: '#7fd06a' };
