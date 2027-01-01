// Read-only observer. Titles, prompts, tool arguments, files, results and environment never enter this layer.
'use strict';
const { hash } = require('./personalities');
class Observer {
  constructor() { this.previous = null; }
  observe(projects, now) {
    const current = new Map(), events = [];
    const change = (key, value, event) => {
      current.set(key, value);
      if (this.previous && this.previous.get(key) !== value && event) events.push({ id: String(hash(key + '|' + value + '|' + event.at)), ...event });
    };
    for (const p of projects.slice(0, 100)) {
      for (const a of (p.agents || []).filter(a => !a.sub).slice(0, 100)) {
        const old = this.previous?.get('agent:' + a.id);
        const type = !old ? 'arrival' : a.status === 'waiting' ? 'waiting' : ['done', 'asleep'].includes(a.status) && !['done', 'asleep'].includes(old) ? 'stopped' : '';
        const facts = { arrival: 'An employee joined this floor.', waiting: 'An employee is waiting for the owner to answer. This is not a failure.', stopped: 'An employee stopped a work turn. Completion or delivery is not verified by this signal.' };
        change('agent:' + a.id, a.status, type ? { type, floor: p.key, actor: a.id, at: a.since || now, fact: facts[type] } : null);
        if (a.failureSeq) change('fail:' + a.id, a.failureSeq, { type: 'tool_failed', floor: p.key, actor: a.id, at: a.failureAt || now, fact: 'A tool step reported a failure. The project outcome is unknown.' });
      }
      for (const t of (p.lifeTasks || []).slice(-200)) {
        const facts = { check: 'Work on a board task is awaiting review.', failed: 'A board task reported a failed attempt.', done: 'A board task was marked done.', todo: 'A board task was queued again; it is not complete.' };
        change('task:' + t.id, t.status, facts[t.status] ? { type: 'task_' + t.status, floor: p.key, actor: t.agent || '', at: t.at || now, fact: `Task #${Number(t.n) || 0}: ${facts[t.status]}` } : null);
      }
      change('version:' + p.key, p.ship?.next || '', p.ship?.next === 'ready' ? { type: 'tests_passed', floor: p.key, actor: '', at: now, fact: 'The combined version passed the configured tests and is ready for the owner. It is not necessarily deployed.' } : null);
    }
    this.previous = current;
    return events.slice(-40);
  }
}
module.exports = { Observer };
