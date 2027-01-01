// A presentation layer over the pixel canvas. Text stays in the DOM for readable, accessible dialogue.
import { V } from './art.js';
const root = document.getElementById('life-bubbles'), caption = document.getElementById('life-caption');
const nodes = new Map(), pending = [], protectedAreas = [];
let visible = false, viewport = '';
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const svgNode = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);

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
  pending.push({ id, name, text, label, previous, priority, anchor: { x: person.x * scale, y: (person.y - 47) * scale } });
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
  const signature = JSON.stringify([item.name, item.label, item.text, width, viewport]);
  node.box.hidden = false;
  if (node.signature !== signature) {
    node.signature = signature; node.speaker.textContent = item.name; node.badge.textContent = 'Fiction · ' + item.label;
    node.words.textContent = item.text; node.box.style.width = width + 'px';
    node.w = node.box.offsetWidth; node.h = node.box.offsetHeight;
  }
  node.box.classList.toggle('life-bubble-previous', item.previous);
  return node;
}
export function endLifeBubbles() {
  const shown = new Set(), occupied = [...protectedAreas], items = pending.sort((a, b) => b.priority - a.priority).slice(0, innerWidth < 600 ? 2 : 3);
  viewport = innerWidth + ':' + innerHeight;
  const intro = document.getElementById('intro');
  if (intro && !intro.hidden) { const r = intro.getBoundingClientRect(); occupied.push({ x: r.x - 6, y: r.y - 6, w: r.width + 12, h: r.height + 12 }); }
  for (const item of items) {
    const node = nodeFor(item, Math.min(item.previous ? 270 : 310, innerWidth - 28)), { w, h } = node, { x, y } = item.anchor;
    const above = y - h - 26, below = y + 66, candidates = [
      [x - w / 2, above], [x - w - 24, above + 26], [x + 24, above + 26],
      [x - w / 2, below], [x - w - 32, y - h / 2], [x + 32, y - h / 2],
      [x - w / 2, above - h - 18],
    ].map(([X, Y]) => ({ x: clamp(X, 14, innerWidth - w - 14), y: clamp(Y, 66, innerHeight - h - 58), w, h }));
    const others = pending.map(q => ({ x: q.anchor.x - 26, y: q.anchor.y - 8, w: 52, h: 70 }));
    const score = r => occupied.reduce((n, o) => n + overlap(r, o) * 16, 0) + others.reduce((n, o) => n + overlap(r, o) * 4, 0) + Math.hypot(r.x + w / 2 - x, r.y + h / 2 - y) + (r.y > y ? 35 : 0);
    const best = candidates.reduce((a, b) => score(a) <= score(b) ? a : b);
    node.box.style.transform = `translate(${Math.round(best.x)}px, ${Math.round(best.y)}px)`;
    const targetX = x - best.x, targetY = y - best.y, up = targetY < h / 2, edge = up ? 2 : h - 2, base = clamp(targetX, 32, w - 32), direction = up ? -1 : 1;
    node.path.setAttribute('d', `M ${base - 10} ${edge} Q ${base - 7} ${edge + direction * 13} ${targetX} ${targetY} Q ${base + 15} ${edge + direction * 10} ${base + 11} ${edge}`);
    occupied.push({ ...best, x: best.x - 8, y: best.y - 8, w: w + 16, h: h + 16 }); shown.add(item.id);
  }
  for (const [id, node] of nodes) if (!shown.has(id)) { node.box.remove(); nodes.delete(id); }
  const current = items.find(i => !i.previous);
  caption.hidden = !current;
  if (current) { const words = `${current.name}, fictional ${current.label}: ${current.text}`; if (caption.textContent !== words) caption.textContent = words; }
}
