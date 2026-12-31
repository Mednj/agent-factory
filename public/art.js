// Pixel art: sprites, people, text and light. Everything draws on one canvas in "logical" pixels.
import { PALETTE, RAMPS, SPRITES } from './sprites.js';
import { THEMES } from './themes.js';
export const cv = document.getElementById('game'), g = cv.getContext('2d', { alpha: false });
export const V = { S: 2, W: 0, H: 0, TOP: 0, F: 1 }; // scale, size, height of the top bar, text size
export const still = matchMedia('(prefers-reduced-motion: reduce)');
export const STATUS = { working: ['Working', '#7fd06a'], thinking: ['Thinking', '#7fb2ff'], waiting: ['Needs you', '#ffc44d'], done: ['Stopped', '#8fe0cf'], asleep: ['Asleep', '#a39ba8'] };
export const GLOW = { edit: '#ff9f50', read: '#64b4ff', run: '#7fe06a', web: '#c78aff', agent: '#ff86c0', plan: '#ffe07a', ask: '#ffc44d', other: '#7fe0d8', think: '#8fa6c8' };
export const TOOL = { edit: 'Editing files', read: 'Reading', run: 'Running a command', web: 'On the web', agent: 'Sending a helper', plan: 'Planning', ask: 'Asking you', other: 'Using a tool', think: 'Thinking' };
const HAIRS = ['bun', 'crop', 'curls', 'long', 'messy', 'mop', 'ponytail', 'shaggy', 'side_part'], HAIR = ['#140a06', '#2a1a0e', '#523210', '#8a5a36', '#c7a34a', '#d86832', '#7a3210', '#a8a8b0'], SKIN = ['#f4c79a', '#e0a870', '#b88050', '#8a5a36', '#c89a64'];
const TEAM = ['#2e62cf', '#b8483a', '#3f8f5a', '#8a55b8', '#c98a2e', '#2f8f98', '#c0588a', '#6b7a2e', '#5a6fb0', '#a85c30'];
export const hash = s => { let h = 2166136261; s = String(s); for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); return (h ^ h >>> 13) >>> 0; };
export const teamColor = k => TEAM[hash(k) % TEAM.length];
export const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const hex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export const ramp = (h, l) => rgb(h).map(v => Math.round(l > 0 ? v + (255 - v) * l * .09 : v * (1 + l * .13)));
export let TH = THEMES.classic, theme = 'classic'; export const setTheme = n => { theme = THEMES[n] ? n : 'classic'; TH = THEMES[theme]; };
let people = false; const OWN = /^(cat|dog|hair|arm|building|christmas|presents)_?/; // people, pets and the city keep their own colours
const cache = new Map();
export function sheet(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
export function kept(key, w, h, draw) { let c = cache.get(key); if (!c) { if (cache.size > 900) cache.clear(); c = sheet(w, h); draw(c.getContext('2d'), c); cache.set(key, c); } return c; }
export const size = n => { const r = SPRITES[n].f[0].split('\n'); return [Math.max(...r.map(l => l.length)), r.length]; };
export const frames = n => SPRITES[n].f.length;
export function sprite(name, colors, frame = 0) {
  const rows = () => SPRITES[name].f[frame].split('\n').map(r => [...r]), [w, h] = size(name);
  const tint = !people && !OWN.test(name) ? TH.tint : null;
  return kept(name + frame + (tint ? theme : '') + (colors ? JSON.stringify(colors) : ''), w, h, q => {
    const im = q.createImageData(w, h), base = { ...PALETTE, ...colors };
    rows().forEach((r, y) => r.forEach((ch, x) => { if (ch !== '.') im.data.set([...(tint || (c => c))(RAMPS[ch] ? ramp(base[RAMPS[ch][0]], RAMPS[ch][1]) : rgb(base[ch])), 255], (y * w + x) * 4); })); q.putImageData(im, 0, 0);
  });
}
// Raising a hand: the seated pose without its right arm, plus an arm held up beside the head, in two waving frames.
for (const [name, from] of [['raise_front', 'typing_0'], ['raise_back', 'typing_back_0']]) {
  const rows = SPRITES[from].f[0].split('\n').map((r, y) => y > 28 ? [...r].map((c, x) => x > (y > 35 ? 20 : 22) ? '.' : c).join('') : r);
  for (const i of [0, 1]) SPRITES[name + '_' + i] = { f: [rows.join('\n')], h: SPRITES[from].h, arm: 'arm_' + i };
}
const ARM = 10, PAD = 12;
for (const i of [0, 1]) SPRITES['arm_' + i] = { f: [Array.from({ length: 42 }, (_, y) => {
  const r = Array(40).fill('.'), fill = (x, s) => [...s].forEach((c, j) => { if (c !== '.') r[x + j] = c; }), lean = i ? 3 : 0;
  if (y < 4) fill(26 + lean, 'SS.SS.SS'.slice(0, y ? 8 : 5)); else if (y < 10) fill(26 + lean, y < 8 ? 'SSSSSSSs' : '.SSSSSs.');
  else if (y < 15) fill(27 + Math.round(lean * (15 - y) / 5), '.SSSs'); else if (y < 34) fill(27, 'WBBBv'); else if (y < 41) fill(22, y < 38 ? 'BBBBBBBBBv' : 'BBBBBBv...');
  return r.join('');
}).join('\n')] };
const person = (a, pose) => { people = true; try { return person_(a, pose); } finally { people = false; } };
function person_(a, pose) { // hair behind, body, hair over, then one dark outline round the lot
  const h = hash(a.id), look = { H: HAIR[h % HAIR.length], S: SKIN[(h >>> 4) % SKIN.length], B: a.shirt, P: a.trousers || '#2a2e44' }, style = HAIRS[(h >>> 9) % HAIRS.length], s = SPRITES[pose], body = sprite(pose, look), W = body.width + PAD * 2, H = body.height + PAD * 2;
  return kept('p' + pose + style + look.H + look.S + look.B + look.P + (a.tie || ''), W, H, o => {
    const raw = sheet(W, H), q = raw.getContext('2d');
    for (const l of ['behind', 'body', 'over']) { if (l === 'body') { q.drawImage(body, PAD, PAD); if (a.tie && s.h && s.h[0] === 'front') { const x = PAD + s.h[1], y = PAD + s.h[2] + 11; q.fillStyle = '#ece6d8'; q.fillRect(x - 3, y, 7, 4); q.fillStyle = a.tie; q.fillRect(x - 1, y, 3, 8); } } else if (s.h) { const n = `hair_${style}_${s.h[0]}_${l}`, hs = SPRITES[n]; if (hs) q.drawImage(sprite(n, look), PAD + s.h[1] - hs.h[1], PAD + s.h[2] - hs.h[2]); } }
    if (s.arm) q.drawImage(sprite(s.arm, look), PAD, PAD - ARM);
    const d = q.getImageData(0, 0, W, H).data, out = o.createImageData(W, H), ink = rgb(PALETTE['κ']);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i + 3]) out.data.set(d.subarray(i, i + 4), i); else if ((x && d[i - 1]) || (x < W - 1 && d[i + 7]) || (y && d[i - W * 4 + 3]) || (y < H - 1 && d[i + W * 4 + 3])) out.data.set([...ink, 255], i); }
    o.putImageData(out, 0, 0);
  });
}
export const rect = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
export const put = (n, x, y, colors, f) => g.drawImage(sprite(n, colors, f), Math.round(x), Math.round(y));
export function flip(im, x, y) { g.save(); g.translate(Math.round(x) + im.width, Math.round(y)); g.scale(-1, 1); g.drawImage(im, 0, 0); g.restore(); }
export function putPerson(a, pose, cx, feet, mirrored) { const c = person(a, pose), y = Math.round(feet - size(pose)[1] - PAD), x = Math.round(cx - c.width / 2); mirrored ? flip(c, x, y) : g.drawImage(c, x, y); }
export function text(s, x, y, color = '#ece4da', { px = 12, align = 'left', max = 0, bold } = {}) {
  const d = devicePixelRatio || 1; g.font = `${bold ? '600 ' : ''}${Math.round(px * V.F) * d / V.S}px "Cascadia Mono",Consolas,ui-monospace,Menlo,monospace`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color;
  if (max && g.measureText(s).width > max) { while (s && g.measureText(s + '…').width > max) s = s.slice(0, -1); s = s.trimEnd() + '…'; }
  g.fillText(s, x, y); return g.measureText(s).width;
}
export const LINE = () => 18 * V.F * (devicePixelRatio || 1) / V.S; // one line of small text
export function plate(s, x, y, color, on, max = 92) {
  const w = text(s, -9999, 0, color, { px: 12, max }) + 6, d = 16 * V.F * (devicePixelRatio || 1) / V.S; x = Math.max(w / 2 + 3, Math.min(V.W - w / 2 - 3, x));
  rect(x - w / 2 - 1, y - d / 2 - 1, w + 2, d + 2, on ? '#e09a5c' : '#16121a'); rect(x - w / 2, y - d / 2, w, d, '#241d26'); text(s, x, y + .5, color, { px: 12, align: 'center', max });
}
export const wave = t => still.matches ? 0 : Math.floor(t * 4) % 2, hop = t => { const p = t % 2.4; return still.matches || p > .5 ? 0 : Math.round(Math.sin(p / .5 * Math.PI) * 4); };
export function bubble(a, x, y, t) {
  const st = a.status, up = still.matches ? 0 : Math.round(Math.sin(t * 5) * 1.5);
  if (st === 'waiting') { rect(x - 6, y - 14 + up, 12, 13, '#16121a'); rect(x - 5, y - 13 + up, 10, 11, '#ffc44d'); rect(x - 1, y - 11 + up, 2, 5, '#2a1c00'); rect(x - 1, y - 5 + up, 2, 2, '#2a1c00'); }
  else if (st === 'thinking') { rect(x - 8, y - 11, 16, 9, '#16121a'); rect(x - 7, y - 10, 14, 7, '#dfe6f2'); const n = still.matches ? 3 : Math.floor(t * 3) % 4; for (let i = 0; i < n; i++) rect(x - 5 + i * 4, y - 7, 2, 2, '#4a5a78'); }
  else if (st === 'done' && a.place?.ask) { rect(x - 6, y - 13 + up, 12, 12, '#16121a'); rect(x - 5, y - 12 + up, 10, 10, '#ffc44d'); rect(x - 1, y - 10 + up, 2, 7, '#2a1c00'); for (const [i, j] of [[-2, -9], [1, -9], [-3, -8], [2, -8]]) rect(x + i, y + j + up, 1, 2, '#2a1c00'); } // an arrow up: this work still has to go to main
  else if (st === 'done') { rect(x - 6, y - 12, 12, 10, '#16121a'); rect(x - 5, y - 11, 10, 8, '#8fe0cf'); for (const [i, j] of [[-3, -7], [-2, -6], [-1, -5], [0, -6], [1, -7], [2, -8], [3, -9]]) rect(x + i, y + j, 1, 2, '#123a34'); }
  else if (st === 'asleep') { const p = still.matches ? .4 : t * .6 % 1; g.globalAlpha = 1 - p * .8; text('z', x + 4 + p * 6, y - 2 - p * 12, '#d8d0e0', { px: 14 }); g.globalAlpha = 1; }
}
/* ---------- light: a dark tint over the room, opened up by pools of lamplight ---------- */
const glow = (r, c, squash) => kept('glow' + r + c + squash, r * 2, r * 2 * squash, q => { q.globalCompositeOperation = 'lighter'; const [a, b, d] = rgb(c), n = Math.max(10, Math.min(26, Math.round(r / 4))); for (let i = 0; i < n; i++) { q.fillStyle = `rgba(${a},${b},${d},${.78 / n})`; q.beginPath(); const k = r * (1 - i / n) ** .95; q.ellipse(r, r * squash, k, k * squash, 0, 0, 7); q.fill(); } });
let map = null, mq = null, lamps = [];
export const light = (x, y, r, c = '#ffcb96', squash = .72, halo = .1) => lamps.push([x, y, Math.round(r), c, squash, halo]);
export function shine(ambient, clear, y0 = V.TOP) { // clear: areas the tint leaves alone, like windows
  if (!map || map.width !== V.W || map.height !== V.H) { map = sheet(V.W, V.H); mq = map.getContext('2d'); }
  mq.globalCompositeOperation = 'source-over'; mq.fillStyle = ambient; mq.fillRect(0, 0, V.W, V.H); mq.fillStyle = '#fff'; for (const c of clear) mq.fillRect(...c);
  mq.globalCompositeOperation = 'lighter'; for (const [x, y, r, c, q] of lamps) mq.drawImage(glow(r, c, q), Math.round(x - r), Math.round(y - r * q));
  g.save(); g.beginPath(); g.rect(0, y0, V.W, V.H - y0); g.clip(); g.globalCompositeOperation = 'multiply'; g.drawImage(map, 0, 0); g.globalCompositeOperation = 'lighter'; for (const [x, y, r, c, q, halo] of lamps) if (halo) { g.globalAlpha = halo; g.drawImage(glow(r, c, q), Math.round(x - r), Math.round(y - r * q)); } g.restore(); g.globalAlpha = 1; lamps = [];
}
