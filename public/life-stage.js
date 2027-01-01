// Presentation-only routines and playback. No requests, operational writes or model calls.
const hash = value => { let n = 2166136261; for (const c of String(value)) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return n >>> 0; };
export const LOOKS = {
  journalist: { short: 'Journalist', activity: 'Collecting office stories', shirt: '#bd8a43', prop: 'paper' },
  auditor: { short: 'Auditor', activity: 'Inspecting the department', shirt: '#707486', prop: 'clipboard' },
  hr: { short: 'HR', activity: 'Checking on colleagues', shirt: '#bc6e96', prop: 'heart' },
  advocate: { short: 'Advocate', activity: 'Considering another approach', shirt: '#876ebc', prop: 'idea' },
  gameMaster: { short: 'Game Master', activity: 'Planning a friendly challenge', shirt: '#519784', prop: 'flag' },
  radio: { short: 'Pixel FM', activity: 'At the radio desk', shirt: '#568dab', prop: 'headphones' },
};
export const canSocialize = (a, demo = false) => !!a && !a.sub && !a.boss && a.status !== 'waiting' && !a.place?.ask && (demo || ['done', 'asleep'].includes(a.status));
export const canSpeak = a => !!a && a.status !== 'waiting' && !a.place?.ask;
export function socialPlans(actors, life, t, demo = false, speakers = []) {
  if (!life?.enabled || !Object.values(life.agents || {}).some(Boolean)) return [];
  const eligible = actors.filter(k => canSocialize(k.a, demo) && k.desk >= 0), cycle = Math.floor(t / 32), phase = t % 32;
  if (!eligible.length || !speakers.length && phase > 24) return [];
  const profiles = new Map((life.people || []).map(p => [p.id, p]));
  eligible.sort((a, b) => speakers.includes(b.a.id) - speakers.includes(a.a.id) || (hash(a.a.id + cycle) % 100 - (profiles.get(a.a.id)?.sociability || 50)) - (hash(b.a.id + cycle) % 100 - (profiles.get(b.a.id)?.sociability || 50)));
  const first = eligible[0], friend = profiles.get(first.a.id)?.friends?.find(id => eligible.some(k => k.a.id === id));
  const second = eligible.find(k => k !== first && k.a.id === friend) || eligible.find(k => k !== first);
  const action = speakers.length || phase > 10 ? 'Catching up' : 'Coffee break';
  return [first, second].filter(Boolean).map((k, i) => ({ id: k.a.id, action: second ? action : 'Stretching', key: cycle + ':' + i, slot: i }));
}
export class SpecialistVisits {
  constructor(now = Date.now) { this.now = now; this.visits = new Map(); this.seen = new Set(); this.entered = new Set(); this.ready = false; this.resetAt = null; }
  ingest(life) {
    if (!life) return;
    if (this.resetAt !== (life.resetAt || 0)) { this.resetAt = life.resetAt || 0; this.visits.clear(); this.seen.clear(); this.entered.clear(); this.ready = false; }
    const baseline = !this.ready, now = this.now(), active = new Map(); this.ready = true;
    for (const h of life.latest || []) {
      if (this.seen.has(h.id)) continue; this.seen.add(h.id);
      if (baseline || !life.enabled || !life.agents?.[h.agent] || !LOOKS[h.agent] || !h.floor) continue;
      const current = this.visits.get(h.agent);
      if (current?.floor === h.floor && (current.active || current.until > now)) Object.assign(current, { headline: h.headline, until: now + 20000 });
      else this.visits.set(h.agent, { key: h.id, id: h.agent, floor: h.floor, startedAt: now, until: now + 30000, headline: h.headline });
    }
    for (const v of life.visits || []) {
      if (!life.enabled || life.paused || !life.agents?.[v.agent] || !LOOKS[v.agent] || !v.floor) continue;
      active.set(v.agent, v.id);
      if (!this.seen.has(v.id)) { this.seen.add(v.id); this.visits.set(v.agent, { key: v.id, id: v.agent, floor: v.floor, active: true, stationary: baseline, startedAt: v.at || now, until: now + 20000 }); }
    }
    for (const [id, v] of this.visits) {
      if (!life.enabled || !life.agents?.[id]) { this.visits.delete(id); continue; }
      if (v.active && active.get(id) !== v.key) { v.active = false; v.until = now + 20000; }
      if (!v.active && v.until <= now) this.visits.delete(id);
    }
    if (this.seen.size > 160) this.seen = new Set([...this.seen].slice(-100));
    if (this.entered.size > 100) this.entered = new Set([...this.entered].slice(-60));
  }
  plans(life, floor) { return !life?.enabled ? [] : [...this.visits.values()].filter(v => v.floor === floor && life.agents?.[v.id] && (v.active || v.until > this.now())).map(v => ({ ...LOOKS[v.id], ...v })); }
  claimArrival(visit) { if (this.entered.has(visit.key)) return false; this.entered.add(visit.key); return !visit.stationary && this.now() - visit.startedAt < 15000; }
}
export const specialistVisits = new SpecialistVisits();
export const specialistPlans = (world, floor) => specialistVisits.plans(world?.life, floor);
export function visitorRoute(s, id, viewport) {
  const P = (x, y) => ({ x, y }), entry = P(s.entry.x, s.entry.y), bottom = viewport.height - 18;
  if (s.key === '#ceo') {
    const i = Object.keys(LOOKS).indexOf(id), x = id === 'radio' ? viewport.width - 120 : 50 + i % 3 * 45, y = id === 'radio' ? s.wall + 16 : s.wall + 130 + Math.floor(i / 3) * 40;
    return [entry, P(s.right, entry.y), P(s.right, bottom), P(x, bottom), P(x, y)];
  }
  if (id === 'radio') return [entry, P(viewport.width - 112, entry.y), P(viewport.width - 112, s.wall + 24)];
  if (id === 'auditor' && s.rack) return [entry, P(s.right, entry.y), P(s.right, bottom), P(s.rack.x - 8, bottom), P(s.rack.x - 8, s.rack.y + 72), P(s.rack.x + 54, s.rack.y + 72)];
  if (['advocate', 'journalist'].includes(id) && s.ML) {
    const x = id === 'advocate' ? 162 : 74, y = s.wall + 18;
    return [entry, P(s.left, entry.y), P(s.left, s.wall + 172), P(113, s.wall + 172), P(113, s.wall + 122), P(178, s.wall + 122), P(178, y), P(x, y)];
  }
  const spot = s.spots[id === 'hr' ? 2 % s.spots.length : 0];
  return [entry, P(s.left, entry.y), P(s.left, bottom), P(spot[0] + (id === 'gameMaster' ? 12 : 0), bottom), P(spot[0], spot[1])];
}
export class LifePlayback {
  constructor() { this.seen = new Set(); this.queues = new Map(); this.current = new Map(); this.resetAt = null; this.enabled = false; }
  ingest(life) {
    if (!life) return;
    this.enabled = life.enabled && life.agents?.gossip !== false;
    if (this.resetAt !== (life.resetAt || 0)) { this.resetAt = life.resetAt || 0; this.seen.clear(); this.queues.clear(); this.current.clear(); }
    if (!life.enabled) return;
    for (const h of life.latest || []) {
      if (!h.lines?.length || this.seen.has(h.id)) continue;
      this.seen.add(h.id); const queue = this.queues.get(h.floor) || []; queue.push(h); this.queues.set(h.floor, queue.slice(-3));
    }
    if (this.seen.size > 100) this.seen = new Set([...this.seen].slice(-60));
    while (this.queues.size > 100) { const key = this.queues.keys().next().value; this.queues.delete(key); this.current.delete(key); }
  }
  replay(h) { if (h?.lines?.length) { this.seen.add(h.id); this.queues.set(h.floor, (this.queues.get(h.floor) || []).filter(q => q.id !== h.id)); this.current.set(h.floor, { entry: h, lineIndex: 0, elapsed: 0 }); } }
  step(floor, dt, visible, eligible = () => true) {
    if (!this.enabled) return null;
    let active = this.current.get(floor);
    if (!active && this.queues.get(floor)?.length) { active = { entry: this.queues.get(floor).shift(), lineIndex: 0, elapsed: 0 }; this.current.set(floor, active); }
    if (!active || !visible) return null;
    let line = active.entry.lines[active.lineIndex];
    while (line && !eligible(line.employee)) line = active.entry.lines[++active.lineIndex];
    if (!line) { this.current.delete(floor); return null; }
    active.elapsed += Math.min(Math.max(0, dt), .2);
    if (active.elapsed > Math.max(9, Math.min(16, line.text.length / 11))) { active.elapsed = 0; active.lineIndex++; }
    return { entry: active.entry, line };
  }
  active(floor) { return this.current.get(floor)?.entry; }
}
export const lifePlayback = new LifePlayback();
