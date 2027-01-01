'use strict';
const hash = s => { let n = 2166136261; for (const c of String(s)) n = Math.imul(n ^ c.charCodeAt(0), 16777619); return n >>> 0; };
const TOPICS = ['coffee', 'green test runs', 'desk plants', 'lunch', 'naming things', 'office cats', 'pixel art', 'documentation'];
const STYLES = ['warm and concise', 'dry one-liners', 'earnest and enthusiastic', 'deadpan and precise', 'curious and playful'];
const safeLabel = (s, fallback = 'Department') => {
  s = String(s || '').slice(0, 100);
  // Labels only: never pass URLs, paths, credentials, or long opaque strings to creative prompts.
  if (/[/\\:=@]|(?:secret|password|token|api.?key|bearer)|[\w-]{32,}/i.test(s)) return fallback;
  return s.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 36).trim() || fallback;
};
function roleOf(a) {
  if (a.manager || a.boss) return 'Manager';
  if (/qa|test|review/i.test(a.role || '')) return 'QA';
  if (/research|explor|plan/i.test(a.role || '')) return 'Researcher';
  return 'Developer';
}
function profile(a, name, now) {
  const seed = hash(a.id), traits = {};
  for (const key of ['humor', 'ambition', 'sociability', 'confidence', 'sarcasm', 'professionalism']) traits[key] = 20 + hash(key + a.id) % 71;
  return { id: a.id, name: a.manager ? 'Manager' : safeLabel(name, 'Employee'), role: roleOf(a), department: safeLabel(a.department), floor: a.floor,
    traits, topics: [TOPICS[seed % TOPICS.length], TOPICS[(seed + 3) % TOPICS.length]], style: STYLES[seed % STYLES.length],
    relationships: [], summary: '', interactions: 0, xp: 0, reputation: 0, title: 'Colleague', awards: [], createdAt: now, lastSeen: now };
}
// Small, deterministic character cards, independent of permissions, runner modes and real promotions.
function card(p, ref) { return { ref, name: p.name, role: p.role, department: p.department, traits: p.traits, topics: p.topics, style: p.style, relationships: (p.relationships || []).slice(0, 2).map(r => ({ name: r.name, kind: r.kind })), memory: `${p.interactions} fictional interactions. Culture title: ${p.title}.` }; }
module.exports = { hash, profile, card, safeLabel };
