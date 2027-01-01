// The inside of a floor: its rooms, its people, the manager, and the CEO's floor on top.
import { TH, theme, setTheme, g, V, still, STATUS, GLOW, hash, teamColor, rgb, hex, ramp, sheet, kept, size, frames, sprite, rect, put, flip, putPerson, text, LINE, plate, wave, hop, bubble, light, shine } from './art.js';
import { sky, windows, festive } from './sky.js';
import { soundOn, playing } from './sound.js';
import { nameOf } from './names.js';
import { lifeVisitors } from './life.js';
import { canSocialize, socialPlans, specialistPlans, specialistVisits, visitorRoute, lifePlayback } from './life-stage.js';
export const CEO = '#ceo', leaving = new Set(); // leaving: fired agents, who carry a box to the elevator
const BANTER = ['Coffee first', 'It works on my desk', 'Who ate my cookie?', 'Nice weather up here', 'Did someone say pizza?', 'I love green tests', 'One more coffee?', 'Tabs or spaces?', 'My code compiled!', 'Ask me for more work', 'The cat sat on my keys', 'I fixed it. I think.', 'No bugs, only surprises'];
const outline = (x, y, w, h, c = '#e09a5c') => { g.strokeStyle = c; g.lineWidth = 2; g.strokeRect(x, y, w, h); };
const dot = (on, x, y) => { rect(x - 1, y - 1, 5, 5, '#0d0a10'); rect(x, y, 3, 3, on); };

/* ---------- things on the walls ---------- */
export function jukebox(x, y, t, S) {
  const on = soundOn(), live = playing() && !still.matches, col = ['#ff9f50', '#ff86c0', '#7fe0d8', '#ffe07a'], c = i => on ? col[(i + (live ? Math.floor(t * 2.5) : 0)) % 4] : '#4a3f48';
  g.globalAlpha = .3; rect(x + 1, y + 42, 30, 4, '#16121a'); g.globalAlpha = 1;
  rect(x + 4, y, 24, 2, '#16121a'); rect(x + 2, y + 2, 28, 42, '#16121a'); rect(x + 5, y + 2, 22, 2, '#8a4a2a'); rect(x + 3, y + 4, 26, 39, '#8a4a2a'); rect(x + 3, y + 4, 2, 39, '#b8693c'); rect(x + 27, y + 4, 2, 39, '#5e2f1a');
  for (let i = 0; i < 9; i++) { rect(x + 5, y + 6 + i * 4, 2, 3, c(i)); rect(x + 25, y + 6 + i * 4, 2, 3, c(i + 2)); } for (let i = 0; i < 5; i++) rect(x + 7 + i * 4, y + 4, 3, 2, c(i + 1));
  rect(x + 8, y + 8, 16, 14, on ? '#3b2440' : '#201a24'); rect(x + 10, y + 9, 12, 12, '#16121a'); rect(x + 9, y + 11, 14, 8, '#16121a'); rect(x + 14, y + 13, 4, 4, on ? '#e09a5c' : '#6a5a50'); const a = live ? t * 4 : .8; rect(x + 15.5 + Math.cos(a) * 4, y + 14.5 + Math.sin(a) * 4, 1, 1, '#a99c92'); rect(x + 15.5 - Math.cos(a) * 4, y + 14.5 - Math.sin(a) * 4, 1, 1, '#a99c92');
  rect(x + 8, y + 25, 16, 3, on ? '#ffe6a0' : '#5a5048'); for (let i = 0; i < 4; i++) rect(x + 9 + i * 4, y + 26, 2, 1, '#8a4a2a'); rect(x + 8, y + 31, 16, 10, '#2a1a16'); for (let i = 0; i < 4; i++) rect(x + 9, y + 32 + i * 2, 14, 1, '#6e4630');
  if (!on) { g.strokeStyle = '#ff8674'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 9, y + 8); g.lineTo(x + 23, y + 22); g.stroke(); }
  if (S.hover?.juke) outline(x, y - 2, 32, 47); S.hits.push({ x: x - 2, y: y - 4, w: 36, h: 52, juke: true });
  if (live) S.after.push(() => { for (const i of [0, 1]) { const p = (t * .45 + i * .5) % 1; g.globalAlpha = Math.min(1, (1 - p) * 1.6); text(i ? '♫' : '♪', x + 26 + Math.sin(p * 6 + i) * 3 + i * 5, y - p * 18, col[i], { px: 18, align: 'center' }); g.globalAlpha = 1; } });
}
const hm = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }), day = ms => Date.now() + 864e5 > ms ? hm(ms) : new Date(ms).toLocaleDateString([], { weekday: 'short' }) + ' ' + hm(ms);
export function linkState(h) { // one honest line about the connection
  if (!h) return ['#a99c92', 'Checking…']; if (h.cli === false) return ['#ff8674', 'Claude Code not found']; if (h.signedIn === false) return ['#ff8674', 'Signed out of Claude'];
  if (h.signInEnds && h.signInEnds - Date.now() < 7 * 864e5) return ['#ffc44d', `Sign-in ends ${new Date(h.signInEnds).toLocaleDateString([], { day: 'numeric', month: 'short' })}`]; return h.cli ? ['#7fd06a', 'Claude connected'] : ['#a99c92', 'Checking…'];
}
export function screen(x, y, w, h, t, world, S, big) { // the meeting-room TV: usage limit and connection
  const H = world?.health, L = H?.limit, blink = still.matches || t % 1.6 < 1.1, row = LINE();
  rect(x - 3, y - 3, w + 6, h + 6, '#0d0a10'); rect(x - 2, y - 2, w + 4, h + 4, '#3a3d48'); rect(x, y, w, h, L ? '#3a1216' : '#0f2230'); for (let i = 0; i < h; i += 3) rect(x, y + i, w, 1, L ? '#33100f' : '#0d1e2a');
  if (L) { text('LIMIT REACHED', x + w / 2, y + h * .3, blink ? '#ffb0a0' : '#c8645a', { px: big ? 18 : 14, bold: true, align: 'center', max: w - 6 }); text(L.until ? 'Back at ' + day(L.until) : 'Back later', x + w / 2, y + h * .3 + row * 1.1, '#ffe0d6', { px: 13, align: 'center', max: w - 6 }); }
  else {
    const list = [['five_hour', '5 h'], ['seven_day', 'Week']].filter(([k]) => H?.windows[k]?.pct != null);
    if (list.length) list.forEach(([k, n], i) => { const q = H.windows[k], Y = y + 5 + row * .4 + i * row * 1.05, bw = w - 66 - (big ? 60 : 0); text(n, x + 5, Y, '#9cc4d8'); rect(x + 31, Y - 3, bw, 6, '#1c3a4a'); rect(x + 31, Y - 3, bw * Math.min(1, q.pct / 100), 6, q.pct > 85 ? '#ff8674' : q.pct > 60 ? '#ffc44d' : '#7fe0b0'); text(q.pct + '%', x + 35 + bw, Y, '#dff0f6'); if (big) text('resets ' + day(q.until), x + w - 5, Y, '#7fa4b4', { px: 11, align: 'right' }); });
    if (list.length && !big && H.windows.five_hour) text('5 h resets ' + day(H.windows.five_hour.until), x + 5, y + 5 + row * .4 + list.length * row * 1.05, '#7fa4b4', { px: 11, max: w - 8 });
    if (!list.length) { text('Usage limit: OK', x + 5, y + 6 + row * .4, '#7fe0b0', { px: 13, max: w - 8 }); text(world?.today ? (world.today < 1000 ? 'Quiet day so far' : `${Math.round(world.today / 1000)}k tokens today`) : 'Start an agent for', x + 5, y + 6 + row * 1.35, '#9cc4d8', { max: w - 8 }); if (!world?.today) text('live numbers', x + 5, y + 6 + row * 2.1, '#9cc4d8', { max: w - 8 }); }
  }
  const [c, s] = linkState(H); rect(x, y + h - row * .95, w, row * .95, 'rgba(0,0,0,.35)'); dot(c, x + 5, y + h - row * .5 - 1); text(s, x + 12, y + h - row * .45, c, { px: 11, max: w - 16 });
  if (S.hover?.tv) outline(x - 4, y - 4, w + 8, h + 8); S.hits.push({ x: x - 3, y: y - 3, w: w + 6, h: h + 6, tv: true });
}
function clock(x, y) { put('wall_clock', x, y); const X = x + 14, Y = y + 14, d = new Date(), hand = (a, l) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.sin(a) * l, Y - Math.cos(a) * l); g.stroke(); }; g.strokeStyle = '#1d1922'; g.lineWidth = 1.5; hand((d.getHours() % 12 + d.getMinutes() / 60) * Math.PI / 6, 5); hand(d.getMinutes() * Math.PI / 30, 8); }

/* ---------- the room itself ---------- */
function planks(q, x, y, w, h, [c, line], seed) {
  const b = rgb(c); q.save(); q.beginPath(); q.rect(x, y, w, h); q.clip(); q.fillStyle = line; q.fillRect(x, y, w, h);
  for (let r = 0; r * 9 < h; r++) for (let X = x - (hash(seed + r) % 90), i = 0; X < x + w; i++) { const k = hash(seed + r + ',' + i), l = 64 + k % 58, f = .95 + (k >>> 6) % 100 / 900; q.fillStyle = hex(b.map(v => v * f)); q.fillRect(X, y + r * 9, l - 1, 8); q.fillStyle = hex(b.map(v => v * f * 1.07)); q.fillRect(X, y + r * 9, l - 1, 1); q.fillStyle = hex(b.map(v => v * f * .9)); if (k % 3) q.fillRect(X + 4 + k % 12, y + r * 9 + 3 + k % 3, 8 + k % 9, 1); X += l; }
  q.restore();
}
function tiles(q, x, y, w, h, a, b, n) { for (let j = 0; j * n < h; j++) for (let i = 0; i * n < w; i++) { const k = hash(i + ':' + j), c = rgb((i + j) % 2 ? a : b).map(v => v * (.96 + k % 9 / 100)); q.fillStyle = hex(c); q.fillRect(x + i * n, y + j * n, Math.min(n, w - i * n) , Math.min(n, h - j * n)); } }
function rug(x, y, w, h, c) { const a = hex(ramp(c, 2)), d = hex(ramp(c, -2)); for (let i = 1; i < h; i += 2) { rect(x - 2, y + i, 2, 1, a); rect(x + w, y + i, 2, 1, a); } rect(x, y, w, h, d); rect(x + 2, y + 2, w - 4, h - 4, a); rect(x + 4, y + 4, w - 8, h - 8, c); for (let i = 8; i < w - 8; i += 8) for (let j = 8; j < h - 8; j += 8) if ((i + j) / 8 % 2) rect(x + i, y + j, 2, 2, d); }
function glass(x, y, w, h, side) { g.fillStyle = 'rgba(160,205,225,.17)'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(220,242,255,.5)'; g.fillRect(x, y, w, 1); if (side) g.fillRect(x + w - 1, y, 1, h); else { g.fillStyle = 'rgba(220,242,255,.16)'; for (let i = 8; i < w - 10; i += 30) { g.beginPath(); g.moveTo(x + i + 10, y + 1); g.lineTo(x + i + 14, y + 1); g.lineTo(x + i + 14 - h * .5, y + h); g.lineTo(x + i + 10 - h * .5, y + h); g.fill(); } } rect(x, y + h - 2, w, 2, '#2a2634'); }
const shadow = (x, y, w, h = 6) => { g.fillStyle = 'rgba(18,12,22,.28)'; g.beginPath(); g.ellipse(x + w / 2, y, w / 2 + 2, h / 2, 0, 0, 7); g.fill(); };

export function layout(count) {
  const wall = V.TOP + 92, ML = V.W > 620 ? 196 : 0, room = V.H - wall, x0 = ML + 40, right = V.W - 40, cols = Math.max(1, Math.min(3, Math.floor((right - x0) / 92))), pitch = Math.min(118, (right - x0) / cols), two = count > cols * 2 && room > 316, pods = two ? 2 : 1, desks = [];
  for (let p = 0; p < pods; p++) for (const face of [0, 1]) for (let c = 0; c < cols; c++) { const x = Math.round(x0 + pitch * c + (pitch - 56) / 2 + 9), y = wall + 46 + p * 152 + (face ? 0 : 42); desks.push({ face, x, y, sx: x + 28, sy: face ? y + 17 : y + 58, lane: face ? y + 12 : y + 73, z: face ? y + 1 : y + 50 }); }
  const py = V.H - 62, spots = ML && room > 250 ? [34, 66, 98, 130, 160].map(x => [x, py]) : [[x0 + 30, V.H - 14], [x0 + 70, V.H - 14], [x0 + 110, V.H - 14]];
  const wide = !two && room > 270 ? V.W - x0 - 6 > 430 : room > 250 && V.W - (x0 + pitch * cols) > (two ? 176 : 0), rack = ML && wide ? { x: V.W - 112, y: V.H - (room > 270 ? 88 : 78) } : null; // the server room, when there is space for it
  return { rack, wall, ML, room, x0, cols, pitch, two, desks, spots, nook: x0 + pitch * cols + 6, low: wall + 46 + 152, entry: { x: V.W - 40, y: wall + 14 }, left: ML ? ML + 20 : 14, right: V.W - 16 };
}
export function scene(key, count) {
  const s = { ...layout(count), key, actors: new Map(), fresh: true, seed: hash(key), species: hash(key + 'pet') % 2 ? 'dog' : 'cat', pet: { x: 0, y: 0, path: [], mode: 'sit', until: 0, dir: 1 }, boss: { x: 0, y: 0, path: [], until: 0, dir: 's', say: '', sayUntil: 0 }, puffs: [] };
  if (key !== CEO) { const w = s.wall; s.bossSpots = s.ML ? [[178, w + 46], [178, w + 122], [24, w + 122], [178, w + 84]] : [[s.x0, V.H - 14]]; [s.boss.x, s.boss.y] = s.bossSpots[0]; s.petSpots = s.ML ? [[80, w + 106], [s.left, V.H - 16], [s.x0 + 60, V.H - 12], [s.rack ? V.W - 150 : V.W - 70, V.H - 14], [s.x0 + 130, s.low - 16]] : [[30, V.H - 14], [V.W - 60, V.H - 14]]; }
  else { const c = V.W / 2; s.bossSpots = [[c - 118, s.wall + 92], [c - 150, s.wall + 118], [c - 96, s.wall + 130]]; [s.boss.x, s.boss.y] = s.bossSpots[0]; s.petSpots = [[c - 40, V.H - 16], [c + 60, V.H - 16], [70, V.H - 40], [V.W - 90, V.H - 40]]; }
  [s.pet.x, s.pet.y] = s.petSpots[hash(key) % s.petSpots.length]; return s;
}
export function sync(s, agents, arriving = () => !s.fresh) { // match real membership, not navigation
  const ids = new Set(agents.map(a => a.id));
  for (const a of agents) {
    let k = s.actors.get(a.id); const added = !k, enter = arriving(a.id); if (!k) { const taken = new Set([...s.actors.values()].map(k => k.desk)); k = { desk: s.desks.findIndex((d, i) => !taken.has(i)), x: s.entry.x, y: s.entry.y, path: [], at: '', delay: 0, was: a.doing }; s.actors.set(a.id, k); }
    if (k.was !== a.doing) { k.was = a.doing; if (a.status === 'working') { k.say = a.doing; k.sayUntil = performance.now() / 1000 + 3.6; } }
    k.a = a; a.shirt = teamColor(s.key); const want = k.lifeAction && canSocialize(a, s.lifeDemo) || a.status === 'done' ? 'lounge' : 'desk'; if (k.at !== want) { k.at = want; go(s, k, want); }
    if (added && !enter) { const end = k.path.at(-1) || (k.desk >= 0 ? { x: s.desks[k.desk].sx, y: s.desks[k.desk].sy } : { x: s.spots[0][0], y: s.spots[0][1] }); Object.assign(k, end, { path: [], moving: false }); }
  }
  for (const [id, k] of s.actors) if (!ids.has(id) && k.at !== 'exit') { k.at = 'exit'; go(s, k, 'exit'); }
  s.fresh = false;
}
export function socialize(s, world, t) {
  s.lifeDemo = !!world?.demo;
  const active = lifePlayback.active(s.key), plans = still.matches ? [] : socialPlans([...s.actors.values()], world?.life, s.lifeAge || 0, s.lifeDemo, active?.lines.map(l => l.employee) || []);
  const ids = new Set(plans.map(p => p.id)), used = new Set([...s.actors.values()].filter(k => !ids.has(k.a.id) && k.at === 'lounge').map(k => k.spot)), slots = s.spots.map((_, i) => i).filter(i => !used.has(i));
  for (const k of s.actors.values()) if (!ids.has(k.a.id)) k.lifeAction = null;
  for (const [i, plan] of plans.entries()) {
    const k = s.actors.get(plan.id), changed = k.lifeAction?.key !== plan.key; k.lifeAction = plan;
    if (changed || k.at !== 'lounge') { k.at = 'lounge'; go(s, k, 'lounge', slots[i] ?? i % s.spots.length); }
  }
  s.lifeVisitors ||= new Map();
  if (!world?.life?.enabled) { s.lifeVisitors.clear(); return; }
  const visitors = specialistPlans(world, s.key), wanted = new Set(visitors.map(v => v.id));
  for (const [id, k] of s.lifeVisitors) {
    k.wanted = wanted.has(id);
    if (!k.wanted && k.stage !== 'leaving') { if (still.matches) s.lifeVisitors.delete(id); else { k.path = k.route.slice(0, -1).reverse(); k.stage = 'leaving'; } }
  }
  for (const plan of visitors) {
    const current = s.lifeVisitors.get(plan.id);
    if (current) { if (current.key !== plan.key) { specialistVisits.claimArrival(plan); current.key = plan.key; if (current.stage === 'leaving') { current.stage = 'arriving'; current.path = current.route.slice(1); } } continue; }
    const route = visitorRoute(s, plan.id, { width: V.W, height: V.H }), enter = specialistVisits.claimArrival(plan) && !still.matches;
    s.lifeVisitors.set(plan.id, { ...plan, x: s.entry.x, y: s.entry.y, dir: 'w', path: enter ? route.slice(1) : [], route, stage: enter ? 'arriving' : 'visiting', wanted: true });
    if (!enter) Object.assign(s.lifeVisitors.get(plan.id), route.at(-1));
  }
}
function go(s, k, to, chosenSpot) {
  if (k.desk < 0) return; const d = s.desks[k.desk], path = []; if (Math.abs(k.x - d.sx) < 2 && Math.abs(k.y - d.sy) < 2) path.push({ x: d.sx, y: d.lane }); let end, lane;
  if (to === 'desk') { end = { x: d.sx, y: d.sy }; lane = d.lane; } else if (to === 'exit') { end = { ...s.entry }; lane = s.entry.y; }
  else { const used = new Set([...s.actors.values()].filter(o => o !== k).map(o => o.spot)); k.spot = chosenSpot ?? s.spots.findIndex((_, i) => !used.has(i)); if (k.spot < 0) k.spot = hash(k.a.id) % s.spots.length; const p = s.spots[k.spot]; end = { x: p[0], y: p[1] }; lane = p[1]; }
  if (to !== 'lounge') k.spot = -1; const y = path[0]?.y ?? k.y, aisle = to === 'lounge' || k.x < s.left + 4 ? s.left : s.right;
  if (Math.abs(y - lane) > 1) path.push({ x: aisle, y }, { x: aisle, y: lane }); path.push({ x: end.x, y: lane }, end); k.path = path; if (still.matches) { k.x = end.x; k.y = end.y; k.path = []; }
}
/* ---------- the manager's rooms: real events send the manager there (goals.js decides which) ---------- */
const SAY = { board: 'Let me think this through', desk: 'I am on it', server: 'I run the tests', review: 'Ready for your yes' };
function spot(s, room) { // where to stand; without space for a room of its own, the wall of the meeting room does
  const w = s.wall, corner = !s.two && s.room > 270; if (room === 'desk') return { zone: 'meet', x: 110, y: w + 57 }; if (room === 'server' && s.rack) return { zone: 'rack', x: s.rack.x + 54, y: s.rack.y + 72 };
  if (corner && room === 'board') return { zone: 'corner', x: s.x0 + 34, y: s.low + 66 }; if (corner && room === 'review') return { zone: 'corner', x: s.x0 + 89, y: s.low + 62 }; return room ? { zone: 'meet', x: room === 'server' ? 74 : 162, y: w + 14 } : { zone: 'meet', x: 178, y: w + 84 };
}
function way(s, b, room) { // through the door of the meeting room and along the aisles, never across a desk
  const w = s.wall, lane = w + 172, P = (x, y) => ({ x, y }), door = [P(178, w + 122), P(113, w + 122), P(113, w + 158), P(s.left, w + 158), P(s.left, lane)], to = spot(s, room), from = b.at ? spot(s, b.at) : { zone: 'meet', x: b.x, y: b.y };
  const gate = q => q.zone === 'meet' ? [P(q.x, q.y === w + 57 ? w + 48 : q.y), P(178, q.y === w + 57 ? w + 48 : q.y), ...door] : q.zone === 'corner' ? [P(q.x, s.low + 68), P(s.left, s.low + 68), P(s.left, lane)] : [P(s.rack.x - 8, q.y), P(s.rack.x - 8, lane)], out = gate(from), in_ = gate(to).reverse(), end = P(to.x, to.y);
  if (from.zone === to.zone) return from.zone === 'meet' ? [out[0], out[1], in_[in_.length - 2], in_[in_.length - 1], end] : [P(to.x, from.y), end]; return [...out, ...in_, end];
}
export function post(s, m, t) { // m: what the server says about this floor's manager
  const b = s.boss, was = b.duty; b.job = m?.status ? m : null; b.duty = s.ML ? m?.room || '' : ''; if (b.duty !== was && was !== undefined && b.duty) { b.say = b.duty === 'server' && !m.status ? 'I test everything together' : SAY[b.duty]; b.sayUntil = t + 5; }
  if ((still.matches || was === undefined) && b.duty !== (b.at || '')) { const q = spot(s, b.duty); b.at = b.duty; b.path = []; b.x = q.x; b.y = q.y; b.moving = false; } // already there when you come in, and always when you want no movement
}
const RACK = { idle: ['#3f8f5a', '#2a5a48', '#3f6f8f'], run: ['#7fe0f0', '#ffe07a', '#7fd06a'], ok: ['#7fd06a', '#5ab04a', '#8fe0cf'], bad: ['#ff6a50', '#a8382c', '#ff9a7a'] };
function servers(s, p, t, things, S) { // small, and only busy when tests really run
  const { x, y } = s.rack, m = p?.boss || {}, run = m.testing || m.room === 'server', state = run ? 'run' : m.result === 'ready' ? 'ok' : ['trouble', 'fixing'].includes(m.result) ? 'bad' : 'idle', c = RACK[state], live = !still.matches;
  things.push([s.wall + 2, () => { rect(x - 2, y + 8, V.W - x + 2, V.H - y, '#1b1a26'); for (let j = 0; j < 7; j++) for (let i = 0; i < 9; i++) if ((i + j) % 2) rect(x + i * 13, y + 10 + j * 13, 13, 13, '#232233'); for (let i = 0; i < 3; i++) rect(x + 18 + i * 32, y + 52, 2, 10 + i * 5, '#0f0e16'); }]);
  for (let i = 0; i < 3; i++) { const X = x + 8 + i * 33; things.push([y + 52, () => { shadow(X, y + 52, 28); rect(X - 1, y - 7, 30, 60, '#0d0a10'); rect(X, y - 6, 28, 58, '#343848'); rect(X, y - 6, 28, 2, '#565c70'); rect(X + 2, y - 2, 24, 50, '#14151f');
    for (let j = 0; j < 8; j++) { const Y = y + j * 6, k = hash(i + ':' + j + ':' + (live ? Math.floor(t * (run ? 7 : .8) + j * .37) : 0)); rect(X + 3, Y, 22, 5, '#262a38'); rect(X + 4, Y + 1, 7 + (run ? k % 5 : 0), 1, '#464c60'); for (let q = 0; q < 3; q++) rect(X + 15 + q * 3, Y + 2, 2, 2, (k >>> q * 3) % 3 || run && !live ? c[(k >>> q) % 3] : '#1a1c28'); } }]); light(X + 14, y + 22, run ? 44 : 26, c[0], .8, run ? .3 : .12); }
  things.push([y + 58, () => glass(x - 4, y - 14, 5, 62, true)]); if (run) light(x + 54, y + 40, 90, c[0], .7, live ? .16 + Math.sin(t * 6) * .05 : .16);
  if (S.hover?.servers) S.after.push(() => outline(x + 4, y - 10, 102, 66)); S.hits.push({ x: x - 2, y: y - 10, w: 112, h: 66, servers: true }); if (state !== 'idle' || s.room > 270 || S.hover?.servers) S.after.push(() => plate(run ? 'Running tests' : state === 'ok' ? 'Tests passed' : state === 'bad' ? 'Tests failed' : 'Servers', x + 56, y - 18, run ? c[0] : state === 'ok' ? '#7fd06a' : state === 'bad' ? '#ff8674' : '#d8ccc0', S.hover?.servers, 100));
}
function walk(k, dt, v) {
  let left = v * dt; k.moving = k.path.length > 0;
  while (left > 0 && k.path.length) { const p = k.path[0], dx = p.x - k.x, dy = p.y - k.y, d = Math.hypot(dx, dy); if (d > .5) k.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy < 0 ? 'n' : 's'; if (d <= left) { k.x = p.x; k.y = p.y; k.path.shift(); left -= d; } else { k.x += dx / d * left; k.y += dy / d * left; left = 0; } }
}
export function step(s, dt, t) {
  s.lifeAge = (s.lifeAge || 0) + dt;
  for (const [id, k] of s.lifeVisitors || []) {
    walk(k, dt, 66);
    if (k.path.length || still.matches) continue;
    if (k.stage === 'arriving') k.stage = 'visiting';
    else if (k.stage === 'leaving') s.lifeVisitors.delete(id);
  }
  for (const [id, k] of s.actors) { if (k.delay > 0) { k.delay -= dt; continue; } walk(k, dt, k.a?.boosted ? 120 : 78); if (k.at === 'exit' && !k.path.length) s.actors.delete(id); }
  if (still.matches) return; const b = s.boss, p = s.pet; walk(b, dt, b.at || b.duty ? 104 : 46); walk(p, dt, 26); const r = hash(s.key + Math.floor(t)), list = s.bossSpots;
  if (!b.path.length && (b.at || '') !== (b.duty || '')) { if (t > (b.stay || 0)) { b.path = way(s, b, b.duty || ''); b.at = b.duty || ''; b.stay = t + b.path.reduce((n, q, i) => n + Math.hypot(q.x - (i ? b.path[i - 1].x : b.x), q.y - (i ? b.path[i - 1].y : b.y)), 0) / 104 + 4; b.until = b.stay + 6; } }
  else if (!b.at && !b.path.length && t > (b.until ||= t + 6)) { const [x, y] = list[r % list.length]; b.path = s.key === CEO ? [{ x, y }] : [{ x: b.x, y: b.y }, { x: 178, y: b.y > s.wall + 100 ? b.y : b.y }, { x: 178, y }, { x, y }]; b.until = t + 9 + r % 9; }
  if (!p.path.length) { if (p.mode === 'walk') { p.mode = r % 3 ? 'sit' : 'sleep'; p.until = t + 9 + r % 16; } if (t > p.until) { const [x, y] = s.petSpots[(r >>> 4) % s.petSpots.length], in_ = s.ML && (x < s.ML) !== (p.x < s.ML), mid = s.key === CEO ? V.H - 16 : in_ ? s.wall + 158 : V.H - 14; p.path = s.ML && s.key !== CEO ? (x < s.ML || p.x < s.ML ? [{ x: p.x < s.ML ? 112 : p.x, y: p.y }, { x: p.x < s.ML ? 112 : p.x, y: mid }, { x: x < s.ML ? 112 : x, y: mid }, { x: x < s.ML ? 112 : x, y }, { x, y }] : [{ x: p.x, y: mid }, { x, y: mid }, { x, y }]) : [{ x: p.x, y: mid }, { x, y: mid }, { x, y }]; p.mode = 'walk'; } }
  if (p.path.length && (p.dir_ = p.path[0].x - p.x)) p.dir = p.dir_ > 0 ? 1 : -1;
}
function drawPet(s, t, things, S) {
  const p = s.pet, n = p.path.length ? `${s.species}_walk_${Math.floor(t * 9) % 8}` : `${s.species}_${p.mode === 'walk' ? 'sit' : p.mode}_${Math.floor(t * 2) % 4}`, [w, h] = size(n), x = p.x - w / 2, y = p.y - h;
  things.push([p.y, () => { shadow(x + 2, p.y - 1, w - 4, 4); p.dir < 0 ? flip(sprite(n), x, y) : put(n, x, y); }]); S.hits.push({ x, y: y - 2, w, h: h + 4, pet: s });
  if (p.love > t) S.after.push(() => text('♥', p.x, y - 6 - (2 - (p.love - t)) * 6, '#ff8674', { px: 18, align: 'center' }));
}
function drawPerson(a, k, t, idle) { shadow(k.x - 10, k.y - 1, 20, 6); if (k.moving) putPerson(a, (k.dir === 'n' ? 'walking_back_' : (idle === 'holding_coffee' && k.dir !== 'n' ? 'walking_coffee_' : 'walking_')) + Math.floor(t * (a.boosted ? 16 : 11)) % 8, k.x, k.y, k.dir === 'w'); else putPerson(a, idle, k.x, k.y); if (k.at === 'exit' && leaving.has(a.id)) { rect(k.x - 9, k.y - 25, 18, 12, '#16121a'); rect(k.x - 8, k.y - 24, 16, 10, '#b8864e'); rect(k.x - 1, k.y - 24, 2, 10, '#e0c088'); rect(k.x + 2, k.y - 30, 2, 6, '#4a8f3a'); rect(k.x, k.y - 30, 6, 3, '#5fb04a'); } }
const lit = c => ({ j: hex(ramp(c, -5)), J: c });
const talk = (s, x, y, S, c = '#ece4da') => S.after.push(() => plate(s, x, y, c, false, 150));

/* ---------- theme details, the board, the shelf and the things you buy ---------- */
function redButton(x, y, t, S) { // the big one under glass
  const on = !!S.world?.access, hot = S.hover?.ceo === 'access', beat = on && !still.matches ? Math.sin(t * 7) * .5 + .5 : 0; rect(x - 1, y + 12, 40, 13, '#16121a'); for (let i = 0; i < 8; i++) rect(x + i * 5 - (i > 7 ? 2 : 0), y + 13, i === 7 ? 3 : 5, 11, i % 2 ? '#1c181e' : '#ffc82e'); rect(x + 5, y + 10, 28, 4, '#5c606c'); rect(x + 5, y + 10, 28, 1, '#8a90a0');
  const d = on ? 5 : 0; [[12, 0], [18, 1], [22, 2], [24, 4], [24, 6]].forEach(([w, r]) => rect(x + 19 - w / 2, y + d + r, w, on ? 2 : 11 - r, r < 5 ? (on ? '#ff5a44' : '#e0281e') : '#a8180f')); rect(x + 7, y + 9, 24, 2, '#7a1410'); rect(x + 12, y + 2 + d, 7, 2, '#ff9a88');
  if (!on) { const up = hot ? 8 : 0; g.fillStyle = 'rgba(190,225,255,.12)'; g.fillRect(x + 3, y - 8 - up, 32, 21); g.strokeStyle = 'rgba(225,242,255,.8)'; g.lineWidth = 1; g.strokeRect(x + 3.5, y - 7.5 - up, 31, 20); rect(x + 6, y - 5 - up, 2, 13, 'rgba(255,255,255,.35)'); rect(x + 9, y - 5 - up, 1, 6, 'rgba(255,255,255,.35)'); }
  light(x + 19, y + 6, on ? 100 + beat * 50 : hot ? 56 : 34, on ? '#ff3a28' : '#ffb0a0', .72, on ? .25 + beat * .3 : .04); S.hits.push({ x: x - 3, y: y - 12, w: 44, h: 38, ceo: 'access' }); if (hot || on) S.after.push(() => plate(on ? 'FULL ACCESS ON' : 'Don’t touch!', x + 46, y - 24, '#ffb0a0', hot, 130));
}
function flair(s, t) { // small touches that belong to a theme
  const w = s.wall, W = V.W; if (TH.glow) { light(W * .3, w - 8, 150, TH.glow, .3, .12); light(W * .75, w - 8, 150, TH.glow2 || TH.glow, .3, .12); }
  if (theme === 'neon') { rect(0, V.TOP + 1, W, 2, TH.glow2); light(W / 2, V.TOP + 4, W * .4, TH.glow2, .12, .1); }
  if (theme === 'space') for (let x = 20; x < W - 90; x += 64) rect(x, w - 7, 18, 2, (Math.floor(t * 1.5) + x) % 3 ? '#35506e' : '#8fe0ff');
  if (theme === 'forest') for (let x = 6; x < W - 96; x += 13) { const r = hash('ivy' + s.key + x), n = 4 + r % 15; rect(x, V.TOP, 1, n, '#3a6a30'); for (let j = 2; j < n; j += 3) rect(x + (j % 2 ? 1 : -2), V.TOP + j, 2, 2, r % 3 ? '#5a9a44' : '#7ab85a'); }
}
function boardAndReviews(p, x, y, things, S) {
  const b = p?.board, n = b ? Math.min(6, b.todo) : 0; things.push([y + 45, () => {
    for (let i = 0; i < n; i++) rect(x + 7 + i % 3 * 8, y + 6 + (i > 2 ? 9 : 0), 6, 7, ['#ffe07a', '#ff9fc8', '#8fe0ff'][i % 3]); for (let i = 0; i < Math.min(2, b?.doing || 0); i++) rect(x + 34, y + 6 + i * 9, 6, 7, '#ffb46a'); for (let i = 0; i < Math.min(2, b?.check || 0); i++) rect(x + 43, y + 6 + i * 9, 6, 7, '#9fe08a');
    if (S.hover?.board) outline(x - 2, y - 2, 60, 46); if (S.hover?.review) outline(x + 64, y + 2, 36, 36);
    if (p?.reviews) for (let i = 0; i < Math.min(4, p.reviews); i++) rect(x + 74, y + 1 - i * 2, 13, 2, i % 2 ? '#c9c2b2' : '#fff6e0');
  }]); S.hits.push({ x: x - 3, y: y - 3, w: 62, h: 50, board: true }, { x: x + 63, y: y - 4, w: 38, h: 42, review: true });
  S.after.push(() => { const l = [b?.todo && b.todo + ' to do', b?.check && b.check + ' to check'].filter(Boolean).join(', '); plate(l || 'Task board', x + 28, y + 51, b?.check ? '#ffc44d' : '#d8ccc0', S.hover?.board, 88); plate(p?.reviews ? p.reviews + ' to review' : 'Review', x + 83, y + 44, p?.reviews ? '#ffc44d' : '#d8ccc0', S.hover?.review, 60); });
}
const CUP = { first: '#d8a04a', ten: '#c8d0dc', hundred: '#ffd75a', board: '#7fe06a', boost: '#ff9f50', night: '#9a8aff', review: '#64b4ff', crowd: '#ff86c0', level5: '#ffe07a', party: '#ff5ac8', shop: '#7fe0d8', days: '#ffa07a' };
function shelf(x, y, S) { // one cup for each trophy
  const won = new Set(S.world?.trophies || []); rect(x - 2, y - 2, 112, 46, '#16121a'); rect(x - 1, y - 1, 110, 44, '#5a3a28'); rect(x + 1, y + 1, 106, 40, '#2a1c18'); for (const j of [0, 1]) rect(x + 1, y + 19 + j * 20, 106, 3, '#8a5a38');
  Object.keys(CUP).forEach((id, i) => { const X = x + 5 + i % 6 * 17, Y = y + 5 + Math.floor(i / 6) * 20, c = won.has(id) ? CUP[id] : '#43322c'; rect(X + 2, Y, 8, 7, c); rect(X, Y + 1, 2, 4, c); rect(X + 10, Y + 1, 2, 4, c); rect(X + 4, Y + 7, 4, 3, c); rect(X + 2, Y + 10, 8, 3, c); if (won.has(id)) rect(X + 3, Y + 1, 2, 4, '#fff8e0'); });
  if (won.size) light(x + 54, y + 20, 70, '#ffd890', .6, .1); if (S.hover?.trophies) outline(x - 3, y - 3, 114, 48); S.hits.push({ x: x - 3, y: y - 3, w: 114, h: 48, trophies: true });
}
function decorate(s, own, t, things, S, add) {
  const w = s.wall, W = V.W, H = V.H, has = n => own.includes(n), live = !still.matches, low = !s.two && s.room > 270;
  if (has('lights')) { const c = ['#ffd070', '#ff8a7a', '#8fe0ff', '#a0f08a']; for (let x = 8, i = 0; x < W - 96; x += 14, i++) { const y = V.TOP + 7 + Math.abs(Math.sin(x / 45)) * 8; rect(x, y - 1, 14, 1, '#2a2226'); rect(x + 5, y, 3, 4, live && (Math.floor(t * 1.5) + i) % 4 === 0 ? '#fff6d0' : c[i % 4]); if (i % 4 === 0) light(x + 6, y + 6, 34, c[i / 4 % 4], .8, .14); } }
  if (has('poster')) { const x = W - 206, y = w - 66; rect(x - 1, y - 1, 26, 36, '#16121a'); rect(x, y, 24, 34, '#22355e'); rect(x + 10, y + 5, 5, 14, '#ece6d8'); rect(x + 11, y + 3, 3, 2, '#e0503a'); rect(x + 11, y + 9, 3, 3, '#64b4ff'); rect(x + 8, y + 15, 2, 5, '#e0503a'); rect(x + 15, y + 15, 2, 5, '#e0503a'); rect(x + 11, y + 19, 3, 4, '#ffb04a'); rect(x + 4, y + 27, 16, 2, '#ffe07a'); for (const [i, j] of [[3, 5], [19, 9], [5, 17], [20, 21]]) rect(x + i, y + j, 1, 1, '#fff'); }
  if (has('disco')) { const x = Math.round((s.ML + W) / 2), y = V.TOP + 22; S.after.push(() => { rect(x, V.TOP, 1, 14, '#5c606c'); for (let j = -7; j <= 7; j++) { const n = Math.floor(Math.sqrt(52 - j * j)); for (let i = -n; i < n; i += 2) rect(x + i, y + j, 2, 1, ['#dfe6f2', '#9fb0cc', '#7f8fb0', '#ffffff'][(Math.floor(t * 5) + i * 3 + j * 5 + 99) % 4]); } }); for (let i = 0; i < 9; i++) { const a = i * .7 + (live ? t * .35 : 0); light(x + Math.cos(a) * W * .34, w + (H - w) * (.45 + Math.sin(a * 1.7) * .35), 15, ['#ff86c0', '#8fe0ff', '#ffe07a', '#a0f08a'][i % 4], .6, .5); } }
  if (has('jungle')) for (const x of [s.ML + 62, s.ML + 92, s.ML + 178]) if (x < W - 190) add(x % 3 ? 'plant_tall' : 'plant_flower', x, w - (x % 3 ? 20 : 6)); if (has('tree')) { const x = low ? s.x0 + 230 : s.ML + 126, y = low ? s.low + 62 : w + 4; things.push([y + 21, () => { rect(x, y + 14, 18, 6, '#16121a'); rect(x + 1, y + 15, 16, 4, '#3a6a7a'); rect(x + 8, y + 5, 3, 10, '#6a4428'); rect(x + 4, y + 8, 5, 2, '#6a4428'); for (const [a, b, c] of [[4, -3, 11], [0, 2, 9], [9, 0, 9]]) { rect(x + a, y + b, c, 5, '#3f7a38'); rect(x + a + 1, y + b, c - 3, 2, '#6ab04e'); } }]); }
  if (has('pizza') && s.ML) things.push([w + 73, () => { const x = 82, y = w + 54; rect(x, y, 20, 10, '#d8c8a8'); rect(x + 2, y + 1, 16, 8, '#e0a040'); rect(x + 3, y + 2, 14, 6, '#ffd060'); for (const [i, j] of [[5, 3], [10, 5], [13, 2]]) rect(x + i, y + j, 2, 2, '#c8402e'); rect(x + 9, y + 1, 1, 8, '#b87828'); }]);
  if (has('duck')) { const d = s.desks[0]; things.push([d.z + 60, () => { const x = d.x + 6, y = d.y + 14; rect(x, y + 3, 9, 5, '#16121a'); rect(x + 1, y + 3, 7, 4, '#ffd94a'); rect(x + 5, y - 1, 5, 5, '#ffd94a'); rect(x + 10, y + 1, 2, 2, '#ff8a3a'); rect(x + 8, y, 1, 1, '#16121a'); }]); }
  if (has('arcade')) { const nook = W - 40 - s.nook > 34, x = nook ? s.nook + 1 : s.rack ? s.rack.x - 46 : W - 66, y = nook ? s.rack ? w + 128 : w + 140 : s.rack ? H - 62 : H - 96; things.push([y + 46, () => { shadow(x, y + 45, 26); rect(x - 1, y - 1, 28, 47, '#16121a'); rect(x, y, 26, 45, '#5a2a7a'); rect(x, y, 26, 7, '#ffd04a'); rect(x + 4, y + 2, 18, 3, '#d8402e'); rect(x + 3, y + 9, 20, 15, '#0c1420'); const f = live ? Math.floor(t * 6) : 0; for (let i = 0; i < 4; i++) rect(x + 5 + i * 4 + f % 3, y + 11, 3, 2, '#7fe06a'); rect(x + 5 + Math.abs((f % 26) - 13), y + 21, 4, 2, '#64b4ff'); rect(x + 7 + Math.abs((f % 26) - 13), y + 20 - f % 7, 1, 2, '#fff'); rect(x + 1, y + 26, 24, 5, '#38184e'); rect(x + 6, y + 24, 2, 4, '#e0503a'); rect(x + 14, y + 27, 2, 2, '#ffe07a'); rect(x + 18, y + 27, 2, 2, '#7fe0d8'); }]); light(x + 13, y + 18, 46, '#a06aff', .8, .2); }
  if (has('pingpong') && low) { const x = s.x0 + 8, y = s.low + 66; things.push([y + 32, () => { shadow(x, y + 32, 82, 8); rect(x - 1, y - 1, 84, 30, '#16121a'); rect(x, y, 82, 24, '#1f7a5a'); rect(x, y, 82, 1, '#e8f4ec'); rect(x, y + 11, 82, 1, '#e8f4ec'); rect(x, y + 24, 82, 4, '#14543e'); rect(x + 6, y + 28, 4, 6, '#2e3038'); rect(x + 72, y + 28, 4, 6, '#2e3038'); rect(x + 40, y - 3, 2, 27, '#d8dce4'); const p = live ? t * .9 % 2 : .3, u = p < 1 ? p : 2 - p; rect(x + 4 + u * 72, y + 10 - Math.abs(Math.sin(u * Math.PI * 2)) * 11, 3, 3, '#fff'); }]); }
  if (has('robot')) { const a = s.ML + 30, b = s.rack ? s.rack.x - 24 : W - 60, p = live ? t / 22 % 2 : .4, x = Math.round(a + (b - a) * (p < 1 ? p : 2 - p)), y = H - 12; things.push([y + 6, () => { shadow(x - 1, y + 5, 17, 5); rect(x, y - 1, 15, 7, '#16121a'); rect(x + 1, y, 13, 5, '#d8dce4'); rect(x + 1, y + 3, 13, 2, '#9aa2b0'); rect(x + 6, y - 2, 3, 2, Math.floor(t * 2) % 2 ? '#7fe06a' : '#3f7a38'); }]); S.hits.push({ x: x - 3, y: y - 6, w: 21, h: 14, robot: true }); if (S.hover?.robot) S.after.push(() => plate('Beep boop', x + 7, y - 12, '#a0f08a')); }
}
export function drawFloor(s, p, t, S) {
  const things = [], w = s.wall, W = V.W, H = V.H, k = sky(), add = (n, x, y, z, f) => { const [a, b] = size(n); things.push([z ?? y + b, () => { if (z == null) shadow(x + 1, y + b - 1, a - 2); put(n, x, y, null, f); }]); };
  setTheme(p?.theme); const own = p?.things || [], warm = TH.lamp, wood = TH.woods[s.seed % 3], team = teamColor(s.key), rugc = TH.rug[s.seed % 4], boosted = p?.boost?.state === 'running';
  g.drawImage(kept(['room', theme, s.key, W, H, s.ML, w].join(), W, H, q => {
    planks(q, 0, w, W, H - w, wood, s.key); if (s.ML) { tiles(q, 0, w, s.ML, 132, ...TH.tile, 12); if (s.room > 250) tiles(q, 0, w + 152, s.ML, H - w, ...TH.tile2, 16); }
    q.fillStyle = 'rgba(20,14,24,.3)'; q.fillRect(0, w, W, 5); q.fillStyle = 'rgba(20,14,24,.14)'; q.fillRect(0, w + 5, W, 6);
  }), 0, 0);
  // wall
  rect(0, V.TOP, W, w - V.TOP, TH.wall); windows(0, V.TOP + 3, W - 90, w - V.TOP - 15, s.key, t); rect(0, w - 12, W, 12, TH.base); rect(0, w - 12, W, TH.glow ? 2 : 1, TH.trim); rect(W - 90, V.TOP, 90, w - V.TOP - 12, TH.side); rect(W - 90, V.TOP, 3, w - V.TOP, TH.base); rect(W - 87, w - 34, 87, 2, TH.trim); flair(s, t);
  const near = [...s.actors.values()].some(k => k.moving && Math.hypot(k.x - s.entry.x, k.y - s.entry.y) < 34); put('door', W - 72, w - 50, null, near ? frames('door') - 1 : 0); rect(W - 58, w - 65, 36, 11, '#16121a'); text(S.name, W - 40, w - 59, '#ffcf9a', { align: 'center', px: 11 }); if (p?.access || S.world?.access) { const b = still.matches || t % 1 < .6; rect(W - 64, w - 64, 5, 8, '#16121a'); rect(W - 63, w - 63, 3, 5, b ? '#ff4a36' : '#7a1c14'); if (b) light(W - 61, w - 60, 44, '#ff3a28', .8, .3); }
  light(W - 40, w - 30, 74, '#d8ecff', .8, .08); jukebox(W - 128, w - 30, t, S); clock(W - 170, V.TOP + 12);
  if (s.ML) screen(14, w - 60, 120, 52, t, S.world, S); if (s.ML) { put('notice_board', 146, w - 44); if (S.hover?.board) outline(144, w - 46, 36, 24); S.hits.push({ x: 142, y: w - 48, w: 40, h: 28, board: true }); }
  // meeting room
  const T = p?.boost?.state === 'running' ? .5 + Math.sin(t * 7) * .12 : 0;
  if (s.ML) {
    things.push([w + 1, () => rug(36, w + 26, 112, 78, rugc)]); add('meeting_sofa', 52, w + 10); add('meeting_table', 70, w + 52); add('meeting_sofa_north', 52, w + 84); add('meeting_chair', 10, w + 46); things.push([w + 74, () => { shadow(147, w + 73, 26); flip(sprite('meeting_chair'), 146, w + 46); }]); add('plant_tall', 4, w - 8); add('floor_lamp', 176, w - 18);
    things.push([w + 146, () => { glass(0, w + 124, 92, 22); glass(134, w + 124, s.ML - 134, 22); rect(90, w + 118, 5, 29, '#1d1926'); rect(131, w + 118, 5, 29, '#1d1926'); rect(s.ML, w + 118, 5, 29, '#1d1926'); }]); things.push([w + 118, () => glass(s.ML, w - 2, 5, 122, true)]);
    if (s.room > 250) { const y = H - 56; things.push([w + 153, () => rug(48, w + 192, 100, 34, rugc)]); if (s.room > 296) add('kitchen_island', 56, w + 184); add('pantry', 6, y); add('vending_machine', s.ML - 36, y - 12, null, Math.floor(t * 3) % frames('vending_machine')); add('pantry_bin', 138, y + 20); add('snack_shelf', 4, w + 154); add('water_cooler', s.ML - 24, w + 156, null, Math.floor(t * 2) % frames('water_cooler')); if (!still.matches) S.after.push(() => { for (let i = 0; i < 3; i++) { const q = (t * .5 + i / 3) % 1; g.globalAlpha = (1 - q) * .4; rect(52 + Math.sin(q * 6 + i) * 2, y - 2 - q * 14, 2, 2, '#fff'); } g.globalAlpha = 1; }); light(60, y + 6, 74, warm); light(s.ML - 22, y + 10, 40, '#7fd8ff', .72, .12); light(96, w + 176, 88, warm); }
    light(96, w + 60, 120, warm, .72, .09); light(184, w - 8, 70, '#ffd08a', .72, .16); light(74, w - 14, 78, S.world?.health?.limit ? '#ff7a68' : '#6ab8e8', .6, .1);
  }
  // the open corner: a place to breathe, or more desks when it gets busy
  if (!s.two && s.room > 270) {
    const y = s.low + 4, x = s.x0 + 6; add('whiteboard', x, y); add('standing_desk', x + 66, y + 4); boardAndReviews(p, x, y, things, S); things.push([y + 20, () => rug(x + 116, y + 34, 128, 58, rugc)]); add('fish_tank', x + 122, y - 4, null, Math.floor(t * 5) % frames('fish_tank')); add('floor_lamp', x + 184, y - 8); add('meeting_sofa_north', x + 136, y + 58); add('side_table', x + 218, y + 60); light(x + 150, y + 14, 58, '#58c8e8', .72, .16); light(x + 192, y, 92, warm, .72, .13); light(x + 40, y + 30, 70, warm);
    if (V.W - x > 330) { add('bookshelf', x + 250, y - 10); add('plant', x + 286, y + 10); if (V.W - x > 420) { add('phone_booth', x + 322, y - 18); light(x + 336, y + 6, 40, '#7fe0f0', .72, .1); } } if (s.rack) { if (festive()) { const X = V.W - s.x0 - 6 > 520 ? V.W - 162 : s.nook + 6, Y = X > s.nook + 6 ? H - 74 : w - 6; add('christmas_tree', X, Y, null, Math.floor(t * 1.5) % frames('christmas_tree')); light(X + 12, Y + 20, 54, ['#ff9a7a', '#8fe08a', '#ffd070'][Math.floor(t * 1.5) % 3], .72, .12); } } else if (festive()) { add('christmas_tree', V.W - 74, H - 74, null, Math.floor(t * 1.5) % frames('christmas_tree')); add('presents', V.W - 98, H - 44); light(V.W - 62, H - 54, 54, ['#ff9a7a', '#8fe08a', '#ffd070'][Math.floor(t * 1.5) % 3], .72, .12); } else add('plant_tall', V.W - 70, H - 68);
  }
  if (s.rack) servers(s, p, t, things, S); if (W - 40 - s.nook > 34) { add('plant_flower', s.nook + 6, w + 60); add('printer', s.nook, w + 96, null, 0); light(s.nook + 14, w + 100, 60, warm); } if (s.ML) add('coat_rack', s.ML + 8, w - 16, w + 4);
  decorate(s, own, t, things, S, add);
  // desks
  const people = [...s.actors.values()], names = [];
  s.desks.forEach((d, i) => {
    const q = people.find(k => k.desk === i), here = q && !q.moving && q.at === 'desk' && !(q.delay > 0), a = q?.a, on = q && !['asleep', 'done'].includes(a.status), c = on ? GLOW[a.cls] || GLOW.think : null, r = hash(s.key + i);
    add('filing_cabinet', d.x - 19, d.y + (d.face ? 10 : 16)); light(d.face ? d.x + 9 : d.x + 47, d.y + (d.face ? 10 : 20), on || !i ? 44 : 34, warm, .72, on ? .16 : .08);
    if (c) { const f = still.matches ? 1 : .9 + Math.sin(t * 9 + i) * .06; light(d.x + 28, d.y + (d.face ? 2 : 10), (a.boosted ? 78 : 60) * f, c, .72, .26); }
    things.push([d.y + size(d.face ? 'desk' : 'desk_north')[1], () => {
      shadow(d.x + 1, d.y + (d.face ? 35 : 43), 54); put(d.face ? 'desk' : 'desk_north', d.x, d.y, !d.face && c ? lit(c) : null);
      if (d.face && c) { rect(d.x + 12, d.y, 32, 1, c); rect(d.x + 26, d.y + 9, 3, 1, c); } else if (c && !still.matches) { for (let j = 0; j < 3; j++) rect(d.x + 16, d.y + 3 + (Math.floor(t * 3) + j * 4) % 11, 5 + hash(j + Math.floor(t * 3) + i) % 18, 1, '#fff'); }
      if (a?.tokens > 2000) for (let j = 0; j < Math.min(6, Math.log2(a.tokens / 1000)); j++) rect(d.x + (d.face ? 45 : 4), d.y + (d.face ? 17 : 24) - j * 2, 9, 2, j % 2 ? '#c9c2b2' : '#ece6d8'); else if (r % 3 === 0) put('plant_succulent', d.x + (d.face ? 38 : 0), d.y + (d.face ? 2 : 12)); if (r % 3 === 1) put('desk_cup', d.x + (d.face ? 6 : 6), d.y + (d.face ? 16 : 20));
      if (here && a.status === 'waiting') { g.globalAlpha = still.matches ? .8 : .45 + Math.sin(t * 5) * .4; outline(d.x - 3, d.y - 3, 62, d.face ? 42 : 50, '#ffc44d'); g.globalAlpha = 1; } if (S.hover?.agent === a?.id && a) outline(d.x - 2, d.y - 2, 60, d.face ? 40 : 48);
    }]);
    if (!d.face) things.push([d.y + (here ? 52 : 46), () => put('desk_chair', d.x + 12, d.y + 42)]);
    if (!q && S.canHire) { S.hits.push({ x: d.x - 4, y: d.y - 2, w: 64, h: d.face ? 40 : 66, hire: i }); if (S.hover?.hire === i) S.after.push(() => { outline(d.x - 2, d.y - 2, 60, d.face ? 40 : 48); plate('New agent here', d.x + 28, d.face ? d.y + 29 : d.y + 69, '#ffcf9a', true); }); }
    if (a) S.hits.push({ x: d.x - 4, y: d.y - (d.face ? 34 : 6), w: 64, h: 72, agent: a.id });
  });
  for (const q of people) {
    if (q.desk < 0 || q.delay > 0) continue; const a = q.a, d = s.desks[q.desk], sit = !q.moving && q.at === 'desk'; a.boosted = p?.boost?.id === a.id && boosted;
    things.push([sit ? d.z : q.y, () => {
      if (!sit) drawPerson(a, q, t, 'holding_coffee'); else if (a.status === 'asleep' && d.face) putPerson(a, 'seated', q.x, q.y + 3); else if (a.status === 'waiting') putPerson(a, (d.face ? 'raise_front_' : 'raise_back_') + wave(t), q.x, q.y - 5 - hop(t));
      else { const f = a.status === 'working' && !still.matches ? Math.floor(t * (a.boosted ? 14 : 6) + q.desk) % 2 : 0; putPerson(a, d.face ? 'typing_' + f : 'typing_back_' + f, q.x, q.y); }
    }]);
    if (a.boosted) { light(q.x, q.y - 20, 70, '#ff7a30', .9, .3); if (!still.matches) S.after.push(() => { for (let i = 0; i < 16; i++) { const u = (t * 1.3 + i / 16) % 1, r = hash(i + 'b'); g.globalAlpha = 1 - u; rect(q.x - 20 + r % 38 + Math.sin(u * 7 + i) * 3, q.y - 2 - u * 58, 3 + (r & 1) - Math.round(u), 3 + (r & 1) - Math.round(u), u < .4 ? '#ffe07a' : u < .7 ? '#ff9f50' : '#e0503a'); } g.globalAlpha = 1; }); }
    if (!sit) S.hits.push({ x: q.x - 14, y: q.y - 46, w: 28, h: 48, agent: a.id }); names.push({ a, q, d, sit });
  }
  // the manager
  const b = s.boss, M = { id: 'manager' + s.key, shirt: '#28304a', trousers: '#1c2233', tie: team }, hot = S.hover?.boss; const seat = b.at === 'desk' && !b.path.length, away = !b.path.length && (['board', 'review'].includes(b.at) || b.at === 'server'); b.moving &&= b.path.length > 0; if (seat) things.push([w + 53 + size('meeting_table')[1], () => { rect(b.x - 9, w + 54, 18, 11, '#16121a'); rect(b.x - 8, w + 55, 16, 9, '#5c6478'); rect(b.x - 2, w + 58, 4, 3, team); }]);
  things.push([b.y, () => { if (seat) putPerson(M, b.job?.status === 'waiting' ? 'raise_front_' + wave(t) : 'typing_' + (still.matches ? 0 : Math.floor(t * 6) % 2), b.x, b.y - 6); else if (away && b.job?.status !== 'waiting' && b.at !== 'review') { shadow(b.x - 10, b.y - 1, 20, 6); putPerson(M, 'walking_back_0', b.x, b.y); } else drawPerson(M, b, t, 'standing'); }]); S.hits.push({ x: b.x - 15, y: b.y - 48, w: 30, h: 52, boss: true });
  S.after.push(() => { plate(b.job && !b.path.length && !hot ? 'Manager: ' + b.job.goal : 'Manager', b.x, b.y + (seat ? 40 : 7), b.job ? STATUS[b.job.status][1] : '#ffcf9a', hot, 150); if (hot) return; if (b.job && t >= b.sayUntil) return bubble(b.job, b.x, b.y - 46, t); if (p?.briefing) bubble({ status: 'thinking' }, b.x, b.y - 46, t); else if (t < b.sayUntil) plate(b.say, b.x, b.y - 54, '#fff1e0', false, 170); });
  if (people.length && !still.matches && !S.world?.life?.enabled) { const r = hash(s.key + Math.floor(t / 13)), q = people.filter(q => q.at === 'lounge' && !q.moving); if (q.length && t % 13 < 4) { const z = q[r % q.length]; S.after.push(() => { if (S.hover?.agent !== z.a.id) plate('Fiction: ' + BANTER[(r >>> 7) % BANTER.length], z.x, z.y - 60, '#fff1e0', false, 170); }); } }
  lifeVisitors(s, S, things, t); drawPet(s, t, things, S); if (T) light(W / 2, w + 100, W * .5, '#ff8a3a', .5, T * .12);
  things.sort((a, b) => a[0] - b[0]).forEach(o => o[1]()); const e = k.day, amb = [152 + 98 * e, 138 + 112 * e, 160 + 88 * e].map((v, i) => Math.min(255, v * TH.amb[i])); if (S.party) party(t); shine(hex(amb), [[0, V.TOP + 3, W - 90, w - V.TOP - 15]]);
  for (const l of names) {
    const { a, q, d, sit } = l, on = S.hover?.agent === a.id || S.open === a.id, c = STATUS[a.status][1], low = sit && !d.face, up = a.status === 'waiting' && sit, top = q.y - (sit ? 44 : 48);
    if (sit) plate(a.sub ? '↳ ' + a.title : nameOf(a) + ': ' + a.title, d.x + 28, d.face ? d.y + 29 : d.y + 69, c, on, s.pitch - 16); else if (q.at === 'exit' && leaving.has(a.id)) plate('Goodbye!', q.x, top - 8, '#fff1e0'); else if (!a.sub || on) plate(on ? nameOf(a) + ': ' + a.title : nameOf(a), q.x, top + 56, c, on, on ? 170 : 84);
    bubble(a, q.x + (up ? -21 : low ? 20 : 0), top + (up ? 10 : low ? 10 : 2), t); if (q.say && t < q.sayUntil && !on && !still.matches && a.status === 'working' && sit) plate(q.say, q.x, top - (low ? 14 : 8), '#fff1e0', false, s.pitch + 6);
  }
  for (const f of S.after) f(); const extra = people.filter(k => k.desk < 0).length; if (extra) plate(`+${extra} without a desk`, W / 2, H - 12, '#ffc44d', false, 160);
}
function party(t) { ['#ff5a8a', '#5ad0ff', '#ffe05a', '#8aff7a', '#c07aff'].forEach((c, i) => light(V.W * (.5 + .45 * Math.sin(t * .9 + i * 1.3)), V.TOP + (V.H - V.TOP) * (.6 + .32 * Math.cos(t * 1.2 + i * 2)), 96, c, .72, .4)); }
export function confetti(t) { for (let i = 0; i < 90; i++) { const r = hash('q' + i), y = ((r >>> 9) + t * (26 + r % 30)) % V.H; if (y > V.TOP) rect((r % V.W) + Math.sin(t * 2 + i) * 6, y, 2, 2 + (r & 1), ['#ff5a8a', '#5ad0ff', '#ffe05a', '#8aff7a', '#c07aff'][r % 5]); } }

/* ---------- the CEO's floor ---------- */
const DESK = [['report', 'Reports', '#64b4ff'], ['order', 'Order all', '#7fe06a'], ['boost', 'Boost', '#ff9f50'], ['link', 'Connection', '#7fe0d8'], ['party', 'Party', '#ff86c0'], ['stop', 'Stop all', '#ff6a58']];
DESK.splice(3, 0, ['night', 'Night shift', '#9a8aff'], ['project', 'New project', '#ffe07a'], ['shop', 'Shop', '#ff86c0'], ['former', 'Former staff', '#c8b49a'], ['life', 'Factory Life', '#7fe0d8']); DESK.find(d => d[0] === 'party')[2] = '#ff5ac8'; export const BUTTONS = DESK.map(d => d[0]);
export function drawCeo(s, t, S) {
  const things = [], w = s.wall, W = V.W, H = V.H, c = W / 2, k = sky(); setTheme(S.world?.ceoTheme); const warm = TH.lamp, add = (n, x, y, f) => { const [a, b] = size(n); things.push([y + b, () => { shadow(x + 1, y + b - 1, a - 2); put(n, x, y, null, f); }]); };
  g.drawImage(kept(['ceo', theme, W, H, w].join(), W, H, q => { planks(q, 0, w, W, H - w, TH.ceo, 'ceo'); q.fillStyle = 'rgba(20,14,24,.3)'; q.fillRect(0, w, W, 5); }), 0, 0);
  rect(0, V.TOP, W, w - V.TOP, theme === 'classic' ? '#3b2c3a' : TH.wall); windows(0, V.TOP + 3, W - 90, w - V.TOP - 15, 'ceo', t); rect(0, w - 12, W, 12, theme === 'classic' ? '#2a1c22' : TH.base); rect(0, w - 12, W, 2, theme === 'classic' ? '#c8964a' : TH.trim); rect(W - 90, V.TOP, 90, w - V.TOP - 12, TH.side); rect(W - 90, V.TOP, 3, w - V.TOP, TH.base); flair(s, t); if (W > 620) shelf(c - Math.min(230, W - 330) / 2 - 124, w - 64, S); put('door', W - 72, w - 50); rect(W - 58, w - 65, 36, 11, '#16121a'); text('CEO', W - 40, w - 59, '#ffcf9a', { align: 'center', px: 11 }); light(W - 40, w - 30, 74, '#d8ecff', .8, .08); jukebox(W - 128, w - 30, t, S);
  const sw = Math.min(230, W - 330), lw = 118; screen(c - sw / 2, w - 74, sw, 58, t, S.world, S, true);
  things.push([w + 1, () => { rug(c - 150, w + 34, 300, Math.min(150, H - w - 60), TH.rug[0]); }]);
  if (W > 620) { add('bookshelf', 10, w - 20); add('bookshelf', 44, w - 20); add('plant_tall', 82, w - 12); add('meeting_sofa', 14, w + 60); things.push([w + 60, () => rug(10, w + 78, 100, 46, TH.rug[1])]); add('meeting_table', 34, w + 96); add('fish_tank', W - 84, w + 74, Math.floor(t * 5) % frames('fish_tank')); add('floor_lamp', 104, w + 40); add('floor_lamp', W - 104, w + 66); add('coat_rack', W - 160, w - 10); light(110, w + 50, 90, warm, .72, .16); light(W - 98, w + 76, 90, warm, .72, .16); light(W - 56, w + 92, 56, '#58c8e8', .72, .16); light(40, w + 20, 80, warm); }
  // the big desk
  const dx = c - 62, dy = w + 86; things.push([dy + 40, () => { shadow(dx, dy + 41, 124, 9); rect(dx - 1, dy - 1, 126, 42, '#16121a'); rect(dx, dy, 124, 14, '#8a4f2c'); rect(dx, dy, 124, 2, '#b8733f'); rect(dx, dy + 14, 124, 26, '#5e3220'); rect(dx, dy + 14, 124, 1, '#3a1d14'); for (const x of [6, 84]) { rect(dx + x, dy + 18, 34, 18, '#6e3c26'); rect(dx + x + 14, dy + 26, 6, 2, '#e0a850'); } rect(dx + 48, dy + 20, 28, 14, '#4a2618'); text('CEO', c, dy + 27.5, '#ffd08a', { align: 'center', px: 12, bold: true }); redButton(c + 18, dy - 9, t, S);  rect(dx + 7, dy - 8, 3, 12, '#c8964a'); rect(dx + 1, dy - 12, 15, 5, '#3f8f5a'); rect(c - 48, dy - 9, 22, 14, '#16121a'); rect(c - 47, dy - 8, 20, 11, '#3a3d48'); rect(c - 49, dy + 5, 26, 3, '#2a2c36'); }]);
  things.push([dy + 2, () => { rect(c - 17, dy - 40, 34, 40, '#16121a'); rect(c - 16, dy - 39, 32, 40, '#4a2230'); rect(c - 13, dy - 36, 26, 30, '#6a3244'); }]); things.push([dy + 3, () => putPerson({ id: 'you', shirt: '#1d1a24', tie: '#c8964a' }, still.matches ? 'seated' : 'typing_' + (t % 6 < 2 ? Math.floor(t * 5) % 2 : 0), c, dy + 13)]); light(dx + 8, dy - 4, 70, '#ffd08a', .72, .2); light(c, dy - 10, 110, warm, .72, .06); light(c, w - 30, 150, S.world?.health?.limit ? '#ff7a68' : '#6ab8e8', .5, .1);
  // the control desk: six big buttons
  const two = W < 560, n = two ? Math.ceil(DESK.length / 2) : DESK.length, gap = Math.min(96, (W - 24) / n), y0 = Math.min(H - (two ? 130 : 66), dy + 92), y = y0; if (W > 620) { add('plant', 20, H - 46); add('snack_shelf', W - 50, H - 58); add('plant_flower', W - 82, H - 44); add('printer', W - 40, w + 134); for (const [px, m] of [[c - 104, 0], [c + 76, 1]]) things.push([dy + 58, () => { shadow(px, dy + 57, 26); m ? flip(sprite('meeting_chair'), px, dy + 30) : put('meeting_chair', px, dy + 30); }]); light(c, y + 10, 190, warm, .45, .05); light(W - 50, H - 40, 70, warm); } DESK.forEach(([id, label, col], j) => { const i = two ? j % n : j, y = y0 + (two && j >= n ? 62 : 0), x = Math.round(c + (i - (n - 1) / 2) * gap - 17), hot = S.hover?.ceo === id, on = id === 'party' && S.party; things.push([y + 34, () => { shadow(x, y + 33, 34); rect(x - 1, y + 7, 36, 27, '#16121a'); rect(x, y + 8, 34, 25, '#4a4454'); rect(x, y + 8, 34, 3, '#6a6276'); rect(x + 3, y + 28, 28, 3, '#38333f'); const down = hot ? 1 : 0; rect(x + 5, y - 2 + down, 24, 13 - down, '#16121a'); rect(x + 6, y - 1 + down, 22, 10 - down, hex(ramp(col, hot || on ? 1 : -1))); rect(x + 6, y - 1 + down, 22, 3, hex(ramp(col, 4))); }]); light(x + 17, y + 4, hot || on ? 46 : 30, col, .72, hot ? .3 : .16); S.after.push(() => plate(label, x + 17, y + 43, hot ? '#fff1e0' : '#d8ccc0', hot, gap - 8)); S.hits.push({ x: x - 4, y: y - 6, w: 42, h: 58, ceo: id }); });
  const b = s.boss, M = { id: 'assistant', shirt: '#5a2f52', trousers: '#241c2c' }; things.push([b.y, () => drawPerson(M, b, t, 'standing')]); S.hits.push({ x: b.x - 15, y: b.y - 48, w: 30, h: 52, ceo: 'report', assistant: true }); S.after.push(() => { plate('Assistant', b.x, b.y + 7, '#ffcf9a', S.hover?.assistant); if (t < b.sayUntil) plate(b.say, b.x, b.y - 54, '#fff1e0', false, 180); });
  if (festive() && W > 620) { add('christmas_tree', 56, H - 78, Math.floor(t * 1.5) % frames('christmas_tree')); add('presents', 82, H - 46); light(68, H - 58, 54, '#ffd070', .72, .12); }
  lifeVisitors(s, S, things, t); drawPet(s, t, things, S); things.sort((a, b) => a[0] - b[0]).forEach(o => o[1]()); if (S.party) party(t); const e = k.day; shine(hex([156 + 94 * e, 140 + 110 * e, 160 + 88 * e].map((v, i) => Math.min(255, v * TH.amb[i]))), [[0, V.TOP + 3, W - 90, w - V.TOP - 15]]); for (const f of S.after) f();
}
