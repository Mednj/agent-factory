// A presentation layer over the pixel canvas. Text stays in the DOM for readable, accessible dialogue.
import { V, hash } from './art.js';
const root = document.getElementById('life-bubbles'), caption = document.getElementById('life-caption');
const nodes = new Map(), pending = [], protectedAreas = [];
let visible = false, viewport = '';
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const svgNode = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
const accents = ['#497a6a', '#8e633e', '#687b9b', '#926374', '#706991'];

export function beginLifeBubbles(show) { visible = show; pending.length = 0; protectedAreas.length = 0; }
export function protectLifeSpeaker(person) {
  if (!visible || !person) return;
  const scale = V.S / (devicePixelRatio || 1);
  protectedAreas.push({ x: person.x * scale - 28, y: (person.y - 66) * scale, w: 56, h: 78 * scale });
}
export function lifeBubble({ id, name, text, person, label = 'Office chatter', previous = false, priority = 10 }) {
  if (!visible || !person || !text) return;
  // Some models prefix the quote with the already displayed speaker name.
  if (text.toLowerCase().startsWith(name.toLowerCase() + ':')) text = text.slice(name.length + 1).trim();
  const scale = V.S / (devicePixelRatio || 1);
  pending.push({ id, name, text, label, previous, priority, scale, anchor: { x: person.x * scale, y: (person.y - 47) * scale } });
}
function nodeFor(item, width) {
  let node = nodes.get(item.id);
  if (!node) {
    const box = document.createElement('article'), byline = document.createElement('div'), speaker = document.createElement('strong'), badge = document.createElement('span'), words = document.createElement('p'), tail = svgNode('svg'), path = svgNode('path');
    box.className = 'life-bubble'; byline.className = 'life-bubble-byline'; words.className = 'life-bubble-words';
    tail.classList.add('life-bubble-tail'); tail.setAttribute('aria-hidden', 'true'); tail.append(path);
    byline.append(speaker, badge); box.append(tail, byline, words); root.append(box);
    node = { box, speaker, badge, words, path }; nodes.set(item.id, node);
  }
  const signature = JSON.stringify([item.name, item.label, item.text, item.previous, width, viewport]);
  node.box.hidden = false;
  node.box.classList.toggle('life-bubble-previous', item.previous);
  if (node.signature !== signature) {
    node.signature = signature; node.speaker.textContent = item.name; node.badge.textContent = 'Fiction';
    node.box.setAttribute('aria-label', item.name + ' · ' + item.label + ' · fiction');
    node.box.style.setProperty('--speaker', accents[hash(item.id) % accents.length]);
    node.words.textContent = item.text; node.box.style.width = width + 'px';
    node.w = node.box.offsetWidth; node.h = node.box.offsetHeight;
  }
  return node;
}
export function endLifeBubbles() {
  const shown = new Set(), occupied = [...protectedAreas], items = pending.sort((a, b) => b.priority - a.priority), limit = innerWidth < 600 ? 1 : 2;
  viewport = innerWidth + ':' + innerHeight;
  const intro = document.getElementById('intro');
  if (intro && !intro.hidden) { const r = intro.getBoundingClientRect(); occupied.push({ x: r.x - 6, y: r.y - 6, w: r.width + 12, h: r.height + 12 }); }
  for (const item of items) {
    if (shown.size >= limit) break;
    const node = nodeFor(item, Math.min(clamp(154 + Math.sqrt(item.text.length) * 9, 212, 278), innerWidth - 28)), { w, h } = node, { x, y } = item.anchor;
    const gap = 14, half = 14 * item.scale, mouth = y + half, above = y - h - gap;
    const candidates = [
      [x - w / 2, above, 'bottom', x, y - 2], [x - w + 28, above, 'bottom', x, y - 2], [x - 28, above, 'bottom', x, y - 2],
      [x + half + gap, mouth - h / 2, 'left', x + half, mouth], [x - half - gap - w, mouth - h / 2, 'right', x - half, mouth],
      [x + half + gap, mouth - 20, 'left', x + half, mouth], [x - half - gap - w, mouth - 20, 'right', x - half, mouth],
      [x + half + gap, mouth - h + 20, 'left', x + half, mouth], [x - half - gap - w, mouth - h + 20, 'right', x - half, mouth],
    ].map(([X, Y, edge, tipX, tipY], i) => ({ x: clamp(X, 14, innerWidth - w - 14), y: clamp(Y, 66, innerHeight - h - 52), w, h, edge, tipX, tipY, i }));
    const others = pending.map(q => ({ x: q.anchor.x - 14 * q.scale, y: q.anchor.y - 4, w: 28 * q.scale, h: 50 * q.scale }));
    const baseOf = r => r.edge === 'bottom' ? { x: clamp(r.tipX, r.x + 18, r.x + w - 18), y: r.y + h - 1 }
      : { x: r.x + (r.edge === 'right' ? w - 1 : 1), y: clamp(r.tipY, r.y + 18, r.y + h - 18) };
    const distance = r => { const b = baseOf(r); return Math.hypot(r.tipX - b.x, r.tipY - b.y); };
    const score = r => occupied.reduce((n, o) => n + overlap(r, o) * 16, 0) + others.reduce((n, o) => n + overlap(r, o) * 8, 0) + distance(r) * 3 + r.i * 3 - (node.placement === r.i ? 10 : 0);
    const best = candidates.reduce((a, b) => score(a) <= score(b) ? a : b);
    // Secondary remarks yield when the group is crowded instead of stretching tails across the room.
    if (shown.size && (occupied.some(o => overlap(best, o) > 4) || others.some(o => overlap(best, o) > 4) || distance(best) > 32)) continue;
    node.placement = best.i;
    node.box.style.transform = `translate(${Math.round(best.x)}px, ${Math.round(best.y)}px)`;
    const base = baseOf(best), dx = best.tipX - base.x, dy = best.tipY - base.y, length = Math.hypot(dx, dy), short = Math.min(16, length) / (length || 1);
    const tip = { x: base.x + dx * short - best.x, y: base.y + dy * short - best.y }, bx = base.x - best.x, by = base.y - best.y, vertical = best.edge === 'bottom';
    node.path.setAttribute('d', `M ${bx - (vertical ? 5 : 0)} ${by - (vertical ? 0 : 5)} L ${tip.x} ${tip.y} L ${bx + (vertical ? 5 : 0)} ${by + (vertical ? 0 : 5)}`);
    occupied.push({ ...best, x: best.x - 8, y: best.y - 8, w: w + 16, h: h + 16 }); shown.add(item.id);
  }
  for (const [id, node] of nodes) if (!shown.has(id)) { node.box.remove(); nodes.delete(id); }
  const current = items.find(i => shown.has(i.id) && !i.previous);
  caption.hidden = !current;
  if (current) { const words = `${current.name}, fictional ${current.label}: ${current.text}`; if (caption.textContent !== words) caption.textContent = words; }
}
