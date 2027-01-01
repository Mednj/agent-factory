// Deterministic simulation mechanics. No model output can choose effects or address real project objects.
'use strict';
const { hash } = require('./personalities');
const CAPS = Object.freeze({ relationships: 12, departments: 100, events: 40, competitions: 12, monthAwards: 12, awards: 8 });
const clamp = (n, low, high) => Math.min(high, Math.max(low, Number(n) || 0));
const freshCulture = () => ({ departments: [], events: [], competitions: [], monthAwards: [] });
function restoreCulture(saved) {
  const c = freshCulture();
  const str = s => typeof s === 'string' && s.length <= 512, list = a => Array.isArray(a) && a.length <= 100 && a.every(str);
  const validators = {
    departments: d => d && str(d.floor) && str(d.name) && Number.isFinite(d.points) && list(d.awards),
    events: e => e && str(e.id) && str(e.title) && Number.isFinite(e.at),
    competitions: cup => cup && str(cup.id) && str(cup.title) && Number.isFinite(cup.endsAt) && ['running', 'finished'].includes(cup.state) && list(cup.winners) && Array.isArray(cup.contestants) && cup.contestants.length <= CAPS.departments && cup.contestants.every(p => p && str(p.floor) && str(p.name) && Number.isFinite(p.start)),
    monthAwards: a => a && str(a.employee) && str(a.name) && str(a.award) && /^\d{4}-\d{2}$/.test(a.period),
  };
  for (const k of Object.keys(c)) if (Array.isArray(saved?.[k])) c[k] = saved[k].slice(-CAPS[k]).filter(validators[k]);
  return c;
}
function initPerson(p) {
  p.relationships = Array.isArray(p.relationships) ? p.relationships.slice(-CAPS.relationships).filter(r => r && typeof r.employee === 'string' && r.employee.length <= 512 && typeof r.name === 'string' && r.name.length <= 40 && Number.isFinite(r.affinity)) : [];
  p.awards = Array.isArray(p.awards) ? p.awards.slice(-CAPS.awards).filter(a => typeof a === 'string' && a.length < 150) : [];
  p.xp = clamp(p.xp, 0, 100000); p.reputation = clamp(p.reputation, 0, 100); p.satisfaction = clamp(p.satisfaction ?? 65, 20, 100);
}
function event(state, e) { state.culture.events.push({ ...e, fictional: true }); state.culture.events = state.culture.events.slice(-CAPS.events); }
function department(state, p) {
  let d = state.culture.departments.find(d => d.floor === p.floor);
  if (!d) {
    d = { floor: p.floor, name: p.department, points: 0, awards: [] }; state.culture.departments.push(d);
    if (state.culture.departments.length > CAPS.departments) state.culture.departments.shift();
  }
  return d;
}
function award(p, label) { if (!p.awards.includes(label)) { p.awards.push(label); p.awards = p.awards.slice(-CAPS.awards); return true; } return false; }
function gain(state, p, xp, now) {
  initPerson(p); const was = p.title;
  p.xp = clamp(p.xp + xp, 0, 100000);
  p.title = p.xp >= 250 ? 'Chief Morale Officer' : p.xp >= 120 ? 'Pixel Fellow' : p.xp >= 60 ? 'Culture Champion' : p.xp >= 20 ? 'Coffee Scholar' : 'Colleague';
  if (was && was !== p.title) event(state, { id: 'promotion:' + p.id + ':' + p.title, at: now, floor: p.floor, type: 'promotion', title: `${p.name} earned the fictional title ${p.title}.` });
}
function relate(a, b, delta, now) {
  let r = a.relationships.find(r => r.employee === b.id);
  if (!r) { r = { employee: b.id, name: b.name, affinity: hash([a.id, b.id].sort().join('|')) % 21 - 10, interactions: 0 }; a.relationships.push(r); }
  r.affinity = clamp(r.affinity + delta, -100, 100); r.interactions++; r.at = now;
  r.kind = r.affinity < -8 ? 'friendly rivalry' : r.affinity >= 12 ? 'friendship' : 'colleague';
  a.relationships.sort((x, y) => y.at - x.at); a.relationships = a.relationships.slice(0, CAPS.relationships);
}
function interactions(state, lines, now, salt) {
  const people = [...new Set(lines.map(l => l.employee))].map(id => state.profiles.find(p => p.id === id)).filter(Boolean);
  for (const p of people) {
    initPerson(p); p.interactions++; gain(state, p, 2, now); p.satisfaction = clamp(p.satisfaction + 1, 20, 100);
    p.summary = 'Recent fictional remarks: ' + lines.filter(l => l.employee === p.id).map(l => l.text).join(' ').slice(-240);
    if (p.interactions % 10 === 0) { p.traits.sociability = Math.min(95, p.traits.sociability + 1); p.reputation = clamp(p.reputation + 1, 0, 100); award(p, 'Coffee conversationalist'); }
  }
  for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
    const a = people[i], b = people[j], delta = a.traits.sarcasm + b.traits.sarcasm > 130 && hash(salt) % 3 === 0 ? -3 : 2;
    relate(a, b, delta, now); relate(b, a, delta, now);
  }
}
function milestone(state, e, now) {
  if (!['task_done', 'tests_passed'].includes(e.type)) return;
  const staff = state.profiles.filter(p => p.floor === e.floor);
  const person = staff.find(p => p.id === e.actor) || staff.find(p => p.id === 'manager:' + e.floor) || staff[0];
  if (!person) return;
  const d = department(state, person); d.points = clamp(d.points + (e.type === 'task_done' ? 10 : 5), 0, 1e6);
  const people = e.type === 'task_done' ? [person] : staff.slice(0, 8);
  for (const p of people) {
    gain(state, p, e.type === 'task_done' ? 15 : 4, now); p.reputation = clamp(p.reputation + 2, 0, 100); p.traits.confidence = Math.min(95, p.traits.confidence + 1);
    award(p, e.type === 'task_done' ? 'Milestone cheerleader' : 'Green pixel ribbon');
    for (const r of p.relationships) { const other = staff.find(q => q.id === r.employee); if (other) { relate(p, other, 1, now); relate(other, p, 1, now); } }
  }
}
function ceremonyPlan(state, people, now) {
  const period = new Date(now).toISOString().slice(0, 7);
  if (state.culture.monthAwards.some(a => a.period === period)) return null;
  const winner = people.filter(p => !p.id.startsWith('manager:')).sort((a, b) => b.xp - a.xp || b.interactions - a.interactions || a.id.localeCompare(b.id))[0];
  return winner ? { employee: winner.id, name: winner.name, period, award: 'Employee of the month (fictional culture)' } : null;
}
function report(state, entry, people, plan) {
  const now = entry.at;
  interactions(state, entry.interview || [], now, entry.id);
  if (entry.agent === 'hr') {
    if (entry.scenario === 'ceremony' && plan && !state.culture.monthAwards.some(a => a.period === plan.period)) {
      const p = state.profiles.find(p => p.id === plan.employee);
      if (p) {
        gain(state, p, 10, now); p.reputation = clamp(p.reputation + 5, 0, 100); award(p, plan.award + ' · ' + plan.period);
        state.culture.monthAwards.push({ ...plan, at: now, fictional: true }); state.culture.monthAwards = state.culture.monthAwards.slice(-CAPS.monthAwards); entry.ceremony = plan;
      }
    }
    if (entry.scenario === 'mediation') for (let i = 1; i < people.length; i++) { relate(people[0], people[i], 4, now); relate(people[i], people[0], 4, now); }
    for (const p of people) p.satisfaction = clamp(p.satisfaction + 2, 20, 100);
    event(state, { id: entry.id, at: now, floor: entry.floor, type: entry.scenario, title: 'Fictional HR ' + entry.scenario + ': ' + entry.headline });
  }
  if (entry.agent === 'gameMaster') {
    event(state, { id: entry.id, at: now, floor: entry.floor, type: entry.scenario, title: entry.headline });
    if (entry.scenario === 'competition') {
      const departments = [...new Set(people.map(p => p.floor))];
      // Include the other currently known departments without touching their real task boards.
      for (const d of state.culture.departments) if (!departments.includes(d.floor)) departments.push(d.floor);
      const contestants = departments.slice(0, CAPS.departments).map(floor => { const p = state.profiles.find(p => p.floor === floor), d = p && department(state, p); return d ? { floor, name: d.name, start: d.points } : null; }).filter(Boolean);
      const competition = { id: entry.id, title: entry.headline, at: now, endsAt: now + 15 * 60000, state: 'running', contestants, winners: [], fictional: true };
      state.culture.competitions.push(competition); state.culture.competitions = state.culture.competitions.slice(-CAPS.competitions); entry.competition = competition;
    }
    if (entry.scenario === 'award' && people[0]) { gain(state, people[0], 5, now); award(people[0], 'Pixel participation prize'); }
    for (const p of people) p.satisfaction = clamp(p.satisfaction + (entry.scenario === 'coffee_shortage' ? -2 : 2), 20, 100);
  }
}
function tick(state, now) {
  let changed = false;
  for (const c of state.culture.competitions) {
    if (c.state !== 'running' || now < c.endsAt) continue;
    c.state = 'finished'; changed = true;
    const scores = c.contestants.map(p => ({ ...p, score: Math.max(0, (state.culture.departments.find(d => d.floor === p.floor)?.points || 0) - p.start) })), best = Math.max(0, ...scores.map(p => p.score));
    const winners = best > 0 ? scores.filter(p => p.score === best) : []; c.winners = winners.map(p => p.name);
    for (const d of state.culture.departments.filter(d => winners.some(w => w.floor === d.floor))) { d.awards.push('Department pixel cup'); d.awards = [...new Set(d.awards)].slice(-CAPS.awards); }
    event(state, { id: c.id + ':finish', at: now, type: 'competition_result', title: c.winners.length ? 'Fictional pixel cup: ' + c.winners.join(', ') : 'Fictional pixel cup ended without scoring milestones.' });
  }
  return changed;
}
module.exports = { CAPS, freshCulture, restoreCulture, initPerson, department, interactions, milestone, ceremonyPlan, report, tick };
