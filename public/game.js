import { TH, setTheme, cv, g, V, still, STATUS, TOOL, hash, teamColor, hex, ramp, rgb, size, frames, sprite, rect, put, putPerson, text, LINE, plate, wave, hop, bubble, light, shine, GLOW } from './art.js';
import { sky, city, windows } from './sky.js';
import { CEO, scene, sync, socialize, post, step, drawFloor, drawCeo, jukebox, linkState, confetti, BUTTONS } from './office.js';
import { nameOf, setBosses } from './names.js';
import { openFind } from './find.js';
import { plain } from './md.js';
import { soundOn, toggleSound, ring } from './sound.js';
import { canOrder, onArmed, hello, order as send } from './orders.js';
import { openLaptop, closeLaptop, laptopAgent, refreshLaptop } from './laptop.js';
import { openPanel, closePanel, refreshPanel, hire, ago } from './panels.js';
import { showIntro, refreshIntro, closeIntro } from './intro.js';
import { lifeSpeech, lifeRadio, lifeOverview, watchLife } from './life.js';
import { lifePlayback, specialistVisits } from './life-stage.js';
import { beginLifeBubbles, endLifeBubbles } from './life-bubbles.js';
import { RoomPresence } from './room-presence.js';
export { STATUS };

const $ = id => document.getElementById(id), now = () => performance.now() / 1000, scenes = new Map(), roomPresence = new RoomPresence();
let world = null, floorKey = null, order = [], scroll = 0, sel = -1, slide = null, fade = 0, party = false, mouse = null;
const S = { hover: null, hits: [], after: [], world: null, name: '', open: null, canHire: false, party: false };
export const project = k => world?.projects.find(p => p.key === k);
const staff = p => (p?.agents || []).filter(a => !a.boss); // the manager's own work is shown by the manager, not at a desk
const all = () => [CEO, ...order], floorName = k => k === CEO ? 'CEO' : 'F' + (order.length - order.indexOf(k)), modal = () => !!document.querySelector('dialog[open]');

function resize() {
  const d = devicePixelRatio || 1; cv.width = innerWidth * d; cv.height = innerHeight * d; V.S = Math.max(1, Math.round(Math.min(cv.width / 760, cv.height / 430))); V.W = Math.floor(cv.width / V.S); V.H = Math.floor(cv.height / V.S); V.TOP = Math.ceil(48 * d / V.S); V.F = Math.max(1, Math.min(1.5, V.S / d / 2)); scenes.clear(); clampScroll();
}
function sceneOf(k) { const n = k === CEO ? 0 : staff(project(k)).length; let s = scenes.get(k); const need = n > 6; if (!s || (k !== CEO && need !== s.big)) { s = scene(k, n); s.big = need; scenes.set(k, s); } return s; }

/* ---------- building ---------- */
const FH = 108, ROOF = 74, GROUND = 30, BW = () => Math.min(V.W - 40, 680), BX = () => Math.round((V.W - BW()) / 2), buildingH = () => ROOF + all().length * FH + GROUND;
function clampScroll() { scroll = Math.max(0, Math.min(scroll, buildingH() - (V.H - V.TOP))); }
let carY = 0;
function drawBuilding(t) {
  setTheme('classic'); const { W, H, TOP } = V, list = all(), bw = BW(), bx = BX(), over = H - TOP - buildingH(), y0 = TOP + (over > 0 ? over : -scroll), clear = [], k = sky(), warm = '#ffcb96';
  city(0, TOP, W, H - TOP, 'out', t); const ground = y0 + buildingH() - GROUND; rect(0, ground, W, GROUND + 4, '#241d28'); rect(0, ground, W, 2, '#4a3d44'); for (const x of [bx - 26, bx + bw + 12]) { put('floor_lamp', x, ground - 46); light(x + 8, ground - 38, 60, warm, .8, .2); }
  const r = y0 + ROOF, sw = 190, sx = bx + bw / 2 - sw / 2, live = still.matches || t % 9 > .25; rect(bx - 6, r - 8, bw + 12, 8, '#16121a'); rect(bx - 5, r - 7, bw + 10, 5, '#6a4e3e'); rect(sx + 12, r - 20, 4, 14, '#2e3038'); rect(sx + sw - 16, r - 20, 4, 14, '#2e3038'); rect(sx, r - 50, sw, 32, '#16121a'); rect(sx + 2, r - 48, sw - 4, 28, '#2a1f24');
  S.after.push(() => { text('AGENT FACTORY', bx + bw / 2, r - 33.5, live ? '#ffc48a' : '#8a6248', { px: 17 * V.S / (devicePixelRatio || 1) / V.F, align: 'center', bold: true }); }); if (live) light(bx + bw / 2, r - 34, 120, '#ff9a4e', .4, .08);
  rect(bx + 30, r - 30, 34, 23, '#16121a'); rect(bx + 31, r - 29, 32, 21, '#3a3f50'); for (let i = 0; i < 4; i++) rect(bx + 34, r - 26 + i * 4, 26, 2, '#242733'); rect(bx + bw - 62, r - 44, 2, 37, '#2e3038'); if (still.matches || t % 2 < 1) rect(bx + bw - 63, r - 47, 4, 4, '#ff6a50'); jukebox(bx + bw - 122, r - 52, t, S);
  const shaft = bx + bw - 46, car = Math.max(0, list.indexOf(S.hover?.floor ?? list[sel] ?? list[1] ?? CEO)); carY += (ROOF + car * FH - carY) * (still.matches ? 1 : .12);
  list.forEach((key, i) => {
    const y = r + i * FH; if (y > H || y + FH < TOP) return; const ceo = key === CEO, p = project(key), agents = p?.agents || [], on = agents.length > 0, hot = S.hover?.floor === key || sel === i, th = (setTheme(ceo ? world.ceoTheme : p?.theme), TH), classic = th.out === 'city', team = ceo ? '#c8964a' : teamColor(key), boosted = p?.boost?.state === 'running', fl = y + FH - 28;
    rect(bx - 5, y, bw + 10, FH, '#16121a'); rect(bx, y, bw - 48, FH - 6, !classic ? th.wall : ceo ? '#4a3040' : ['#6a4a3e', '#5a4450', '#5e4c40'][hash(key) % 3]); rect(bx, y, 4, FH - 6, team);
    const fx = bx + 140, fw = shaft - fx - 6; windows(fx, y + 6, fw, 48, key, t); rect(bx, fl, bw - 48, 22, ceo && classic ? '#6e4432' : th.strip[0]); for (let q = 0; q < bw - 48; q += 31) rect(bx + q + hash(key) % 9, fl + 7, 22, 1, ceo && classic ? '#5a3628' : th.strip[1]); rect(bx, fl, bw - 48, 1, '#16121a');
    const warm = th.lamp, base = y + FH - 9; if (th.glow) { rect(bx, y + 1, bw - 48, 1, th.glow2 || th.glow); light(bx + bw / 2, y + 6, bw * .4, th.glow2 || th.glow, .16, .12); } const stand = (n, x, f) => { const [, h] = size(n); put(n, x, base - h, null, f); };
    if (ceo) { stand('bookshelf', fx + 4); stand('plant_tall', fx + 42); stand('fish_tank', fx + fw - 64, Math.floor(t * 5) % frames('fish_tank')); stand('floor_lamp', fx + 76); const c = fx + fw / 2; rect(c - 60, y + 14, 120, 26, '#0d0a10'); rect(c - 58, y + 16, 116, 22, world.health?.limit ? '#3a1216' : '#0f2230'); const [lc, ls] = world.health?.limit ? ['#ffb0a0', 'Limit reached'] : linkState(world.health); S.after.push(() => text(ls, c, y + 27.5, lc, { px: 11, align: 'center', max: 110 })); putPerson({ id: 'you', shirt: '#1d1a24', tie: '#c8964a' }, 'seated', c, base - 16); rect(c - 41, base - 27, 82, 27, '#16121a'); rect(c - 40, base - 26, 80, 8, '#8a4f2c'); rect(c - 40, base - 18, 80, 17, '#5e3220'); light(fx + 84, base - 40, 74, warm, .8, .16); light(c, y + 28, 80, '#6ab8e8', .6, .12); light(c, base - 24, 70, warm, .7, .1); light(fx + fw - 36, base - 28, 46, '#58c8e8', .8, .16); }
    else {
      const M = { id: 'manager' + key, shirt: '#28304a', trousers: '#1c2233', tie: team }, m = Math.max(1, Math.min(4, Math.floor((fw - 78) / 74))), shown = staff(p).sort((a, b) => (b.status === 'waiting') - (a.status === 'waiting')).slice(0, m), dx0 = fx + 66;
      stand('floor_lamp', fx + 2); light(fx + 10, base - 40, 66, warm, .85, .15); putPerson(M, 'standing', fx + 36, base); 
      for (let j = 0; j < m; j++) {
        const a = shown[j], dx = dx0 + j * ((fw - 74) / m), dy = base - 36, c = a && !['done', 'asleep'].includes(a.status) ? GLOW[a.cls] || GLOW.think : null;
        if (a) { a.shirt = team; const busy = a.status === 'working' && !still.matches; if (a.status === 'waiting') putPerson(a, 'raise_front_' + wave(t), dx + 28, dy + 15 - hop(t)); else putPerson(a, busy ? 'typing_' + (Math.floor(t * 6 + j) % 2) : 'seated', dx + 28, dy + 17); }
        put('desk', dx, dy); light(dx + 9, dy + 10, a ? 40 : 30, warm, .72, a ? .14 : .07); if (c) { rect(dx + 12, dy, 32, 1, c); light(dx + 28, dy + 2, 50, c, .72, .24); }
        if (a) S.after.push(() => bubble(a, dx + (a.status === 'waiting' ? 6 : 28), dy - (a.status === 'waiting' ? 14 : 28), t + j));
      }
      if (p?.boss?.status) S.after.push(() => bubble(p.boss, fx + 36, base - 46, t)); if (staff(p).length > m) S.after.push(() => plate('+' + (staff(p).length - m), shaft - 20, y + 16, '#ece4da')); if (boosted) light(fx + fw / 2, base - 30, fw * .5, '#ff7a30', .4, .2 + (still.matches ? 0 : Math.sin(t * 6) * .06));
    }
    S.after.push(() => lifeOverview(key, fx, y, fw, S, t));
    clear.push([fx + 2, Math.max(TOP, y + 8), fw - 4, 44]); rect(bx + 10, y + 11, 122, 80, '#16121a'); 
    S.after.push(() => {
      const L = LINE(), x = bx + 18, c = s => agents.filter(a => s.includes(a.status)).length, need = c(['waiting']), busy = c(['working', 'thinking']); rect(bx + 11, y + 12, 120, 78, hot ? '#54382a' : '#2d2229'); rect(bx + 11, y + 12, 120, 2, team);
      text(ceo ? 'Top floor' : 'Floor ' + (order.length + 1 - i), x, y + 24, '#c2b0a0'); if (p?.level?.n > 1) { text('Lv ' + p.level.n, bx + 126, y + 24, '#ffd75a', { px: 11, align: 'right' }); } text(ceo ? 'CEO office' : p?.name || '', x, y + 24 + L, '#fff1e0', { px: 15, bold: true, max: 106 });
      text(ceo ? 'Your controls' : boosted ? `Boost, round ${p.boost.round}` : !on ? 'Manager only' : agents.length + (agents.length > 1 ? ' agents' : ' agent'), x, y + 24 + L * 2.05, boosted ? '#ff9f50' : '#d2c4b6', { max: 106 }); if (!ceo) text(need ? need + (need > 1 ? ' need you' : ' needs you') : p?.ship?.ask && !busy ? (p.ship.next ? 'Ready to deploy' : p.ship.ask + ' not in main') : p?.reviews && !busy ? p.reviews + ' to review' : busy ? busy + ' busy' : on ? 'All stopped' : ago(p?.last), x, y + 24 + L * 3, need || ((p?.reviews || p?.ship?.ask) && !busy) ? '#ffc44d' : busy ? '#7fd06a' : '#b5a79c', { max: 106 });
      if (hot) { g.strokeStyle = '#e09a5c'; g.lineWidth = 2; g.strokeRect(bx - 1, y + 1, bw - 44, FH - 8); }
    });
    rect(shaft, y, 44, FH, '#231d28'); rect(shaft + 21, y, 2, FH, '#0f0c12'); S.hits.push({ x: bx, y: Math.max(TOP, y), w: bw, h: FH, floor: key });
  });
  setTheme('classic'); const cy = y0 + carY; g.drawImage(sprite('door'), shaft + 1, cy + FH - 46, 42, 40); rect(shaft + 1, cy + FH - 6, 42, 2, '#5c606c'); light(shaft + 22, cy + FH - 26, 44, '#bfe8ff', .8, .1);
  if (r > TOP) clear.push([0, TOP, W, r - 8 - TOP]); clear.push([0, TOP, bx - 6, H], [bx + bw + 6, TOP, W, H]); const e = k.day; shine(hex([158 + 92 * e, 144 + 106 * e, 164 + 84 * e]), clear); for (const f of S.after) f();
}

/* ---------- loop ---------- */
function updateRoom(s, p, t, dt) {
  if (s.lastTick === t) return; s.lastTick = t;
  if (s.key !== CEO) { sync(s, staff(p), id => roomPresence.claimArrival(s.key, id)); post(s, p?.boss, t); }
  socialize(s, world, t); step(s, dt, t);
}
function view(key, t, dt) {
  if (!key) return drawBuilding(t); const s = sceneOf(key), p = project(key); S.name = floorName(key); S.canHire = canOrder() && !!p?.path; S.open = laptopAgent();
  updateRoom(s, p, t, dt); if (!s.greeted) { s.greeted = true; s.boss.sayUntil = t + 7; s.boss.say = key === CEO ? greet() : brief(p); } key === CEO ? drawCeo(s, t, S) : drawFloor(s, p, t, S); if (key !== CEO) lifeSpeech(s, S, dt);
}
const count = (l, ...s) => l.filter(a => s.includes(a.status)).length, everyone = () => world.projects.flatMap(p => p.agents);
function greet() { const l = everyone(), n = count(l, 'waiting'), b = count(l, 'working', 'thinking'); return world.health?.limit ? 'We hit the usage limit' : n ? `${n} waiting for you` : b ? `${b} working right now` : 'All quiet. Click me'; }
function brief(p) { const l = p?.agents || [], n = count(l, 'waiting'), b = count(l, 'working', 'thinking'); return n ? (n > 1 ? `${n} need your answer` : 'Someone needs your answer') : p?.ship?.ask ? p.ship.next ? 'A new version is ready' : 'Some work needs your permission' : b ? `${b} working right now` : 'Click me and ask me anything'; }
let prev = now();
function frame() {
  requestAnimationFrame(frame); const t = now(), dt = Math.min(.1, t - prev); prev = t; g.setTransform(V.S, 0, 0, V.S, 0, 0); g.imageSmoothingEnabled = false; S.world = world; S.party = party; S.lifeVisible = !modal() && !document.hidden && !slide; beginLifeBubbles(S.lifeVisible); rect(0, 0, V.W, V.H, '#16121a'); if (!world) { endLifeBubbles(); return; }
  // Keep previously visited rooms alive while viewing the building or another floor.
  for (const [key, s] of scenes) { const p = project(key); if (key !== CEO && !p) scenes.delete(key); else updateRoom(s, p, t, dt); }
  if (slide) { // both floors move together, like riding past them in the elevator
    slide.p += dt * 2.3; const p = Math.min(1, slide.p), e = p < .5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2, h = V.H - V.TOP; S.hover = null;
    for (const [k, off] of [[slide.from, -slide.dir * e * h], [floorKey, slide.dir * (1 - e) * h]]) { S.hits = []; S.after = []; g.save(); g.beginPath(); g.rect(0, V.TOP, V.W, h); g.clip(); g.translate(0, Math.round(off)); g.beginPath(); g.rect(0, V.TOP, V.W, h); g.clip(); view(k, t, dt); g.restore(); }
    rect(0, V.TOP + Math.round(slide.dir > 0 ? (1 - e) * h : e * h) - 3, V.W, 6, '#16121a'); if (p >= 1) slide = null;
  } else { S.hits = []; S.after = []; view(floorKey, t, dt); if (mouse && !modal()) point(false); }
  lifeRadio(S); if (siren > t) { g.globalAlpha = still.matches ? .15 : .1 + Math.abs(Math.sin(t * 6)) * .22; rect(0, V.TOP, V.W, V.H, '#ff2a18'); g.globalAlpha = 1; } if ((party || cheer > t) && !still.matches) confetti(t); if (fade > 0) { g.globalAlpha = Math.min(1, fade); rect(0, 0, V.W, V.H, '#16121a'); g.globalAlpha = 1; fade -= dt * 4; }
  endLifeBubbles();
}
/* ---------- where you are ---------- */
function route() { // the address remembers where you are, so Back works
  const q = new URLSearchParams(location.hash.slice(1)), f = q.get('floor') || null, a = q.get('agent'), p = q.get('panel');
  if (f !== floorKey) { const l = all(), i = l.indexOf(floorKey), j = l.indexOf(f); if (floorKey && f && i >= 0 && j >= 0 && !still.matches) slide = { from: floorKey, dir: j > i ? 1 : -1, p: 0 }; else { fade = still.matches ? 0 : 1; slide = null; } floorKey = f; if (f && f !== CEO) did('floors', f); S.hover = null; sel = -1; tip(); showIntro(f && f !== CEO ? f : null); }
  a ? openLaptop(a) : closeLaptop(); p ? openPanel(p, f) : closePanel(); if (p === 'manager' || p === 'report') did(p); hud();
}
export const goTo = (floor, agent, panel) => { const q = new URLSearchParams(); if (floor) q.set('floor', floor); if (agent) q.set('agent', agent); if (panel) q.set('panel', panel); location.hash = q; };
export const floorNo = k => order.length - order.indexOf(k), here = () => floorKey, floors = () => order.map(project).filter(Boolean), getWorld = () => world;
const did = (what, extra) => { if (world?.missions?.l.some(m => m.id === what && m.n < m.of) && canOrder()) send('mission', { what, extra }).catch(() => { }); };
export const hopFloor = d => hop_(d);
function hop_(d) { const l = all(); if (!floorKey) return goTo(d > 0 ? l[0] : l[l.length - 1]); if (slide) return; const n = l[l.indexOf(floorKey) + d]; if (n) goTo(n); }
export function setParty() { party = !party; ring('level'); if (party && canOrder()) send('party').catch(() => { }); return party; }
function act(h) {
  if (!h) return; tip();
  if (h.juke) { toggleSound(); if (soundOn()) did('sound'); $('live').textContent = soundOn() ? 'Sound on' : 'Sound off'; } else if (h.tv) goTo(floorKey, null, 'link'); else if (h.boss || h.servers) goTo(floorKey, null, 'manager'); else if (h.board) goTo(floorKey, null, 'board'); else if (h.review) goTo(floorKey, null, 'review'); else if (h.trophies) goTo(CEO, null, 'trophies'); else if (h.robot) ring('pet'); else if (h.ceo) h.ceo === 'party' ? setParty() : goTo(CEO, null, h.ceo);
  else if (h.hire != null) hire(floorKey); else if (h.pet) { h.pet.pet.love = now() + 2; ring('pet'); did('pet'); } else if (h.floor) goTo(h.floor); else if (h.agent) goTo(floorKey, h.agent);
}
/* ---------- pointing: tooltips ---------- */
const HELP = { report: ['Reports', 'What every project is doing'], order: ['Order all', 'Give one task to several projects'], boost: ['Boost', 'One agent keeps working toward a goal, round after round, until it is done or your chosen end comes'], night: ['Night shift', 'Agents work while you sleep and leave a report for the morning'], project: ['New project', 'Open a folder, create a project or copy one from GitHub. It becomes a new floor. Floors you removed come back from here too'], shop: ['Shop', 'Spend the coins your agents earn on decorations'], former: ['Former employees', 'Agents you fired. Rehire them or delete them for good'], link: ['Connection', 'Claude, usage limits and start-up'], party: ['Party', 'Lights and confetti'], access: ['The big red button', 'Gives every agent full access, so nobody asks you anything anymore. It warns you first'], stop: ['Stop all', 'Stop every agent started from here'] };
function tipFor(h) {
  if (h.ceo === 'life') return ['Factory Life', 'Local AI stories, culture and CEO controls'];
  if (h.juke) return ['Jukebox', soundOn() ? 'Click to turn the sound off' : 'Click to turn the sound on']; if (h.tv) return ['Usage and connection', 'Click for details']; if (h.board) { const b = project(floorKey)?.board || {}; return ['Task board', 'Write down tasks. Agents pick them up one by one', b.auto ? 'Automatic is on' : '']; } if (h.review) return ['Review desk', 'See what agents changed, then keep it, undo it or commit it']; if (h.trophies) return ['Trophies', `${world.trophies?.length || 0} won so far`]; if (h.robot) return ['Cleaning robot', 'It is very proud of this floor']; if (h.servers) { const b = project(floorKey)?.boss || {}; return ['Server room', b.testing ? 'The finished work is being tested together' : b.result === 'ready' ? 'Your finished changes passed their tests' : 'This is where work is tested']; } if (h.boss) { const b = project(floorKey)?.boss; return b?.goal && b.state === 'doing' ? ['Manager: ' + b.goal, plain(b.doing), b.helpers ? `${b.helpers} helper${b.helpers > 1 ? 's' : ''} at work` : 'Click to follow it'] : ['Manager', 'Click to give a goal or ask something']; } if (h.assistant) return ['Assistant', 'Click for reports on every project']; if (h.ceo) return HELP[h.ceo];
  if (h.pet) return [h.pet.species === 'dog' ? 'Office dog' : 'Office cat', 'Click to pet']; if (h.hire != null) return ['Free desk', 'Click to start a new agent']; if (h.floor) return h.floor === CEO ? ['CEO office', 'Reports, orders to all floors, boost'] : null;
  const a = h.agent && everyone().find(a => a.id === h.agent); if (!a) return null; const l = [nameOf(a) + ': ' + a.title, a.place ? a.place.label + '. ' + a.place.text : plain(a.doing)], m = Math.max(0, Math.round((Date.now() - a.started) / 6e4)); l.push([(a.place ? 'Stopped' : STATUS[a.status][0]) + (a.cls && a.status === 'working' ? ', ' + TOOL[a.cls].toLowerCase() : ''), a.tasks[1] ? `${a.tasks[0]} of ${a.tasks[1]} tasks` : '', a.tokens ? `${Math.round(a.tokens / 100) / 10}k tokens` : '', m < 1 ? 'just started' : m < 60 ? `${m} min` : `${Math.round(m / 60)} h`].filter(Boolean).join('  ·  ')); l.color = a.status === 'working' ? GLOW[a.cls] || STATUS.working[1] : STATUS[a.status][1]; return l;
}
let shown = ''; function tip(l) { const el = $('tip'), key = l ? l.join('|') : ''; if (key !== shown) { shown = key; el.hidden = !l; if (l) { el.replaceChildren(...l.map((s, i) => { const d = document.createElement(i ? 'p' : 'strong'); d.textContent = s; return d; })); el.style.borderColor = l.color || ''; } } if (l && mouse) { const w = el.offsetWidth, h = el.offsetHeight; el.style.left = Math.max(8, Math.min(innerWidth - w - 8, mouse.x + 16)) + 'px'; el.style.top = (mouse.y + 20 + h > innerHeight - 8 ? mouse.y - h - 12 : mouse.y + 20) + 'px'; } }
function point(moved) { const d = devicePixelRatio || 1, x = mouse.x * d / V.S, y = mouse.y * d / V.S, h = S.hits.findLast(h => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h) || null; if (moved || !(sel >= 0)) S.hover = h; if (moved && h) sel = -1; cv.style.cursor = h ? 'pointer' : 'default'; tip(h && tipFor(h)); return h; }
cv.addEventListener('pointermove', e => { mouse = { x: e.clientX, y: e.clientY }; if (!slide) point(true); });
cv.addEventListener('pointerleave', () => { mouse = null; S.hover = null; tip(); });
cv.addEventListener('click', e => { mouse = { x: e.clientX, y: e.clientY }; closeIntro(); if (!slide) act(point(true)); if (e.pointerType === 'touch') { mouse = null; tip(); } });
cv.addEventListener('wheel', e => { if (!floorKey) { scroll += e.deltaY * (devicePixelRatio || 1) / V.S; clampScroll(); } }, { passive: true });
let touch = 0; cv.addEventListener('touchstart', e => touch = e.touches[0].clientY, { passive: true });
cv.addEventListener('touchmove', e => { if (!floorKey) { const y = e.touches[0].clientY; scroll += (touch - y) * (devicePixelRatio || 1) / V.S; touch = y; clampScroll(); } }, { passive: true });
addEventListener('keydown', e => {
  if (modal() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'PageDown' || e.key === 'PageUp') { hop_(e.key === 'PageDown' ? 1 : -1); return e.preventDefault(); }
  if (/^(BUTTON|A|TEXTAREA|INPUT|SELECT)$/.test(document.activeElement?.tagName) && e.key === 'Enter') return;
  const list = !floorKey ? all().map(floor => ({ floor })) : floorKey === CEO ? [...BUTTONS.map(ceo => ({ ceo })), { ceo: 'access' }, { trophies: true }] : [{ boss: true }, { board: true }, { review: true }, ...(project(floorKey)?.agents || []).map(a => ({ agent: a.id }))], dir = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (e.key === 'm' || e.key === 'M') act({ juke: true }); else if (e.key === 'Escape' && floorKey) goTo();
  else if (dir && list.length) { sel = sel < 0 ? (dir > 0 ? 0 : list.length - 1) : (sel + dir + list.length) % list.length; mouse = null; S.hover = list[sel]; tip(); if (!floorKey) { const y = ROOF + sel * FH; scroll = Math.max(y + FH - (V.H - V.TOP), Math.min(scroll, y)); clampScroll(); } const h = list[sel]; $('live').textContent = h.floor ? (h.floor === CEO ? 'CEO office' : project(h.floor)?.name) : tipFor(h)?.slice(0, 2).join(': ') || ''; e.preventDefault(); }
  else if (e.key === 'Enter' && sel >= 0) act(list[sel]);
});
export function neighbour(id, d) { const l = project(floorKey)?.agents || [], i = l.findIndex(a => a.id === id); if (l.length) goTo(floorKey, l[(i + d + l.length) % l.length].id); }
export const leaveLaptop = () => goTo(floorKey);
$('back').onclick = () => goTo(); $('up').onclick = () => hop_(-1); $('down').onclick = () => hop_(1); $('new').onclick = () => hire(floorKey); $('life').onclick = () => goTo(CEO, null, 'life'); $('life-watch').onclick = () => watchLife(world, goTo);
$('alert').onclick = () => { for (const p of world.projects) for (const a of p.agents) if (a.status === 'waiting') return goTo(p.key, a.id); };
$('full').onclick = () => world.access ? goTo(CEO, null, 'access') : goTo(floorKey, null, 'manager'); $('ship').onclick = () => { const l = world.projects.filter(p => p.ship?.ask); l.length === 1 ? goTo(l[0].key, null, l[0].ship.next ? 'manager' : 'manager:code') : goTo(floorKey, null, 'ship'); }; $('help').onclick = () => goTo(floorKey, null, 'help'); $('coins').onclick = () => goTo(floorKey, null, 'shop'); $('state').onclick = () => goTo(floorKey, null, 'link');
/* ---------- updates ---------- */
let toastTimer = 0; export function toast(s) { const e = $('toast'); e.textContent = s; e.hidden = false; if (e.showPopover) { if (e.matches(':popover-open')) e.hidePopover(); e.showPopover(); } clearTimeout(toastTimer); toastTimer = setTimeout(() => { e.hidden = true; if (e.hidePopover && e.matches(':popover-open')) e.hidePopover(); }, 7000); }
let siren = 0; export const alarm = () => { siren = now() + 4; ring('alarm'); };
let cheer = 0; function alertUser(title, body, go) { if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return; const n = new Notification(title, { body: plain(body).slice(0, 180), tag: title }); n.onclick = () => { focus(); go?.(); n.close(); }; }
const before = new Map(), told = new Set(); let heard = false;
const jump = id => { for (const p of world.projects) if (p.agents.some(a => a.id === id)) goTo(p.key, id); };
function listen() { // compare with the last update: what deserves a sound?
  const sounds = new Set(); for (const a of everyone()) { const was = before.get(a.id); if (heard && was !== a.status) { if (a.status === 'waiting') { sounds.add('hand'); alertUser(nameOf(a) + ' needs you', a.title, () => jump(a.id)); } else if (a.status === 'done' && was && !a.sub) { sounds.add('done'); alertUser(nameOf(a) + ' stopped working', a.title, () => jump(a.id)); } else if (!was && !a.sub) sounds.add('arrive'); } before.set(a.id, a.status); }
  for (const s of ['hand', 'done', 'arrive']) if (sounds.has(s)) { ring(s); break; } for (const n of world.notices || []) if (!told.has(n.id)) { told.add(n.id); if (heard) { toast(n.text); if (n.kind) ring(n.kind === 'coins' ? 'coin' : 'level'); if (n.kind === 'level' || n.kind === 'trophy') cheer = now() + 5; if (!n.kind) alertUser('Agent Factory', n.text); } } heard = true;
}
function hud() {
  if (!world) return; const l = everyone(), need = count(l, 'waiting'), p = project(floorKey), busy = l => count(l, 'working', 'thinking'), list = all(), i = list.indexOf(floorKey), [c, s] = world.health?.limit ? ['#ff8674', 'Limit reached'] : linkState(world.health);
  $('life-watch').hidden = !world.life?.enabled; $('life-watch').textContent = world.life?.busy ? 'Factory Life · writing a local story… · Watch' : 'Factory Life · coffee, colleagues & visitors · Watch';
  $('back').hidden = !floorKey; $('up').hidden = $('down').hidden = !floorKey; $('up').disabled = i <= 0; $('down').disabled = i >= list.length - 1; $('new').hidden = !(p?.path && canOrder() && (world.canRun || world.demo)); const sh = world.projects.filter(p => p.ship?.ask); $('ship').hidden = !sh.length; $('ship').textContent = sh.length === 1 ? sh[0].name + (sh[0].ship.next ? ': ready to deploy' : ': needs your permission') : sh.every(p => p.ship.next) ? sh.length + ' projects ready to deploy' : sh.length + ' projects need your permission'; $('alert').hidden = !need; $('alert').textContent = need === 1 ? '1 agent needs you' : need + ' agents need you'; $('state').textContent = s; $('state').style.setProperty('--c', c);
  const set = (a, b) => { const sm = document.createElement('small'); sm.textContent = b; $('title').replaceChildren(a, sm); }; p ? set(p.name, `${p.agents.length} here, ${busy(p.agents)} busy`) : floorKey === CEO ? set('CEO office', `${l.length} agent${l.length === 1 ? '' : 's'}, ${busy(l)} busy`) : set('Agent Factory' + (world.demo ? ' (demo)' : ''), `${l.length} agent${l.length === 1 ? '' : 's'}, ${busy(l)} busy`);
  const every = world.access, fl = p?.access; $('full').hidden = !(every || fl); $('full').textContent = every ? 'FULL ACCESS ON' : 'Full access here'; $('coins').hidden = world.coins == null; $('coins').textContent = `◉ ${world.coins || 0}`; document.title = (need ? `(${need}) ` : '') + (p ? p.name + ' · ' : '') + 'Agent Factory'; const em = $('empty'); em.hidden = world.projects.length > 0 || !!floorKey; if (!em.hidden) { em.innerHTML = '<h2></h2><p></p><p></p>'; const [h, a, b] = em.children; const gone = world.removed?.length; h.textContent = gone ? 'Every floor is removed' : 'No projects yet'; a.textContent = gone ? 'Bring one back from the CEO office, under New project.' : world.found ? 'Start Claude Code in any project folder and its floor will open here within a second.' : 'I can’t find Claude Code’s session folder on this computer.'; b.textContent = 'Watching: ' + world.watching.join(', '); }
}
onArmed(() => { hud(); refreshPanel(); }); hello();
const es = new EventSource('/events');
let version = null; es.onmessage = e => { const w = JSON.parse(e.data); if (!w.version && w.projects?.length !== undefined && !('coins' in w)) { const m = $('empty'); m.hidden = false; m.innerHTML = '<h2>The factory was updated</h2><p>Close its window in the taskbar, then double-click <strong>start</strong> again.</p>'; return; } if (version && w.version !== version) return location.reload(); version = w.version; world = w; roomPresence.observe(w.projects); lifePlayback.ingest(w.life); specialistVisits.ingest(w.life); setBosses(w.projects.flatMap(p => p.boss?.ids || [])); const keys = world.projects.map(p => p.key), first = !order.length; order = first ? keys : [...keys.filter(k => !order.includes(k)), ...order.filter(k => keys.includes(k))]; if (floorKey && floorKey !== CEO && !project(floorKey)) goTo(); clampScroll(); listen(); hud(); refreshLaptop(); refreshPanel(); refreshIntro(); };
es.onopen = hello; es.onerror = () => { $('title').textContent = 'Reconnecting to the factory…'; $('state').textContent = 'Factory not running'; $('state').style.setProperty('--c', '#ff8674'); };
addEventListener('resize', resize); addEventListener('hashchange', route); resize(); route(); frame();
