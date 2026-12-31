// The project card: when you step onto a floor, it says which project this is and what was last worked on here.
import { goTo, project, floorNo } from './game.js';
import { ago } from './panels.js';
import { nameOf } from './names.js';
import { placeTag } from './ship.js';
import { lastActive } from './when.js';

const box = document.getElementById('intro');
const el = (t, c, ...k) => { const e = document.createElement(t); if (c) e.className = c; e.append(...k.filter(x => x != null && x !== '')); return e; };
const button = (label, fn, c) => { const b = el('button', c, label); b.type = 'button'; b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
let key = null, open = false, data = null, asked = 0, sig = '';

export async function showIntro(k) { // called on every change of floor; null hides it
  key = k; data = null; sig = ''; open = !!k; box.hidden = !k; if (!k) return;
  draw(); await load(k);
}
export function closeIntro() { if (key && open) { open = false; sig = ''; draw(); } }
export function refreshIntro() { if (key && Date.now() - asked > 15e3) load(key); else draw(); }
async function load(k) {
  asked = Date.now();
  try { const d = await (await fetch('/floor?key=' + encodeURIComponent(k))).json(); if (k === key) { data = d; draw(); } } catch { }
}
const count = (l, ...s) => l.filter(a => s.includes(a.status)).length;
function draw() {
  const p = project(key); if (!p) { box.hidden = true; return; } const label = 'Floor ' + floorNo(key);
  const d = data, f = d?.facts, b = d?.brief, done = d?.done, about = b?.about || f?.about || '', agents = p.agents || [], need = count(agents, 'waiting'), busy = count(agents, 'working', 'thinking'), todo = d?.board?.tasks?.filter(t => t.status === 'todo').length || 0, commit = f?.commits?.[0], active = lastActive(p.last, done?.at, commit?.at);
  const s = JSON.stringify([key, open, label, p.name, p.level?.n, d && [about, f?.stack, done, todo, commit, b?.status], need, busy, agents.length, active]); if (s === sig) return; sig = s;
  box.classList.toggle('open', open); box.hidden = false;
  if (!open) { // folded: one line that still names the project and its latest result
    box.replaceChildren(button(el('span', '', el('strong', '', p.name), done ? el('span', 'dim', ' · last worked on: ' + done.title) : null, ' ▸'), () => { open = true; sig = ''; draw(); }, 'fold'));
    box.firstChild.title = 'Show what this project is and what was last worked on'; return;
  }
  const now = [need ? `${need} need${need > 1 ? '' : 's'} you` : '', busy ? `${busy} working` : '', !need && !busy ? (agents.length ? 'everyone has stopped' : 'nobody at a desk') : '', todo ? `${todo} task${todo > 1 ? 's' : ''} on the board` : '', p.ship?.ask ? `${p.ship.ask} not in main` : '', d?.reviews?.filter(r => r.status === 'open').length ? 'changes to review' : ''].filter(Boolean).join(' · ');
  const last = !d ? el('p', 'dim', 'Looking at the latest work…')
    : done ? el('div', 'last', el('h3', '', 'Last worked on ', el('small', '', ago(done.at) + ' · ' + nameOf(done))), el('strong', '', done.title), done.place && done.place.code !== 'none' ? el('p', '', placeTag(done.place), done.place.text) : null, done.said ? el('p', 'said', done.said) : null, button('Read the whole conversation', () => goTo(key, done.id), 'link'))
      : commit ? el('div', 'last', el('h3', '', 'Last change ', el('small', '', ago(commit.at))), el('strong', '', commit.text))
        : el('p', 'dim', 'Nothing has been finished on this floor yet.');
  box.replaceChildren(...[
    el('div', 'top', el('span', 'kicker', [label, p.level?.n > 1 ? 'Level ' + p.level.n : '', f?.branch ? 'branch ' + f.branch : '', active].filter(Boolean).join(' · ')), button('✕', closeIntro, 'x')),
    el('h2', '', p.name),
    d ? el('p', 'about', about || (f ? 'No README yet. Ask the manager for a briefing to learn what this project is.' : 'Known only from a Claude chat.')) : null,
    f?.stack?.length ? el('p', 'dim stack', f.stack.join(' · ')) : null,
    b?.status ? el('p', 'status', b.status) : null,
    last,
    el('p', 'now', now),
    el('div', 'acts', button('Manager', () => goTo(key, null, 'manager')), button('Task board', () => goTo(key, null, 'board')), button('Got it', closeIntro, 'yes'))].filter(Boolean));
  box.querySelector('.x').setAttribute('aria-label', 'Fold the project card');
}
