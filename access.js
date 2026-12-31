// Full access: you decided that some agents no longer have to ask. Every request they make is approved in your name
// and written down here. It ends when you take it back, or at the time you chose.
'use strict';
const store = require('./store');
const A = () => { const a = store.get('access', { all: 0, floors: {}, agents: {} }), now = Date.now(), over = u => u > 0 && u <= now; if (over(a.all)) a.all = 0; for (const m of [a.floors, a.agents]) for (const k in m) if (!m[k] || over(m[k])) delete m[k]; return a; }; // -1: until you take it back
const LOG = () => store.get('access-log', []), HOW = { hour: 36e5, night: 0, always: -1 };
const until = h => { if (!Object.hasOwn(HOW, h)) throw new Error('Choose how long.'); if (h === 'always') return -1; if (h === 'hour') return Date.now() + HOW.hour; const d = new Date(); d.setHours(9, 0, 0, 0); if (+d <= Date.now()) d.setDate(d.getDate() + 1); return +d; };
exports.set = (scope, key, on, how) => { const a = A(), u = on ? until(how || 'always') : 0; if (scope === 'all') { a.all = u; if (!on) { a.floors = {}; a.agents = {}; } } else if (scope === 'floor' || scope === 'agent') { if (!key) throw new Error('Choose who gets access.'); const m = scope === 'floor' ? a.floors : a.agents; if (u) m[key] = u; else delete m[key]; } else throw new Error('Unknown access.'); store.save('access'); };
exports.why = (agent, floor) => { const a = A(); return a.all ? 'all' : a.floors[floor] ? 'floor' : a.agents[agent] ? 'agent' : ''; };
exports.until = (agent, floor) => { const a = A(); return a.all || a.floors[floor] || a.agents[agent] || 0; };
exports.all = () => A().all; exports.floor = f => A().floors[f] || 0;
exports.note = e => { const l = LOG(); if (l[0] && l[0].agent === e.agent && l[0].detail === e.detail && Date.now() - l[0].at < 3000) return; l.unshift({ at: Date.now(), ...e }); l.length = Math.min(l.length, 300); store.save('access-log'); };
exports.log = () => LOG().slice(0, 100);
exports.view = () => { const a = A(); return { all: a.all, floors: { ...a.floors }, agents: { ...a.agents } }; };
