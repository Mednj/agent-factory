// Goals: you tell a floor's manager what you want to reach, and the manager carries it out. The manager is one Claude session
// for the whole goal. It decides alone whether to do everything itself or to give separate parts to helpers (subagents):
// nothing here asks for helpers or forbids them. The work is collected, tested and offered to you like any other job.
// One goal at a time on each floor; the next ones wait here. No AI in this file, and nothing in it uses tokens.
'use strict';
const crypto = require('crypto'), store = require('./store'), results = require('./results');
const MIN = 6e4, MOST = 10, KEEP = 20, TRIES = 5; // waiting goals; goals kept per floor; how often one goes on by itself after an interruption
let F = {}; exports.init = (f, demo) => { F = f; if (demo) return; let n = 0; for (const g of all()) if (g.state === 'doing') { n++; if (++g.tries > TRIES) { g.state = 'stopped'; g.why = 'It was interrupted too often.'; } else { g.state = 'paused'; g.back = Date.now() + MIN; g.why = 'The factory was closed.'; } } if (n) save(); }; // F: launch, limit, notice, name, ready, here, known, changed (server.js)
const data = () => store.get('goals', {}), all = () => Object.values(data()).flat(), save = () => { store.save('goals'); F.changed?.(); };
const L = floor => Object.hasOwn(data(), floor) ? data()[floor] : [], cut = (s, n) => { s = String(s ?? '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const pick = id => { const g = all().find(g => g.id === id); if (!g) throw new Error('This goal is no longer here.'); return g; };
const of = exports.of = agent => agent ? all().find(g => g.agent === agent) || null : null;
exports.agents = floor => L(floor).map(g => g.agent).filter(Boolean);
exports.has = agent => !!of(agent);

/* ---------- what the manager is asked ---------- */
const HOW = '\n\nYou carry this out as the manager of this project, from start to finish. How you do it is your own decision: do it all yourself, or give separate parts to subagents where that really makes the result better or faster. Both are fine, and nobody checks which one you choose. Don’t spend tokens on anything the goal doesn’t need. If you do hand parts out, wait for their results and check them before you finish. Decide technical questions yourself. Test what you made the way this project is tested, and repair what fails.';
const TAIL = '\n\nWhen you finish, answer for a project manager who doesn\'t read code. First sentence: what is new or better for the people who use this project. Then, in at most four more short sentences: how you tested it, and what is still missing or uncertain, if anything. Your folder is collected when you stop, so don\'t push, merge, deploy or switch branches, and don\'t talk about git.' + results.ASK;
exports.prompt = (text, words) => text + (words && words.trim() !== text.trim() ? '\n\nThe owner’s own words for this: ' + words.trim() : '') + HOW + TAIL;
const ON = 'You were interrupted before this goal was finished. Look at what is already done, then go on from there and finish it.' + TAIL;
const MORE = text => 'The owner answers you, or adds something to this work:\n\n' + text + '\n\nYou already know this project and what you did here, so go on from there and don’t study it all again.' + TAIL;

/* ---------- a goal's life ---------- */
exports.give = (floor, text, files, words = '') => { // words: what you wrote, when the manager made the goal out of it
  text = cut(text, 6000); if (!text) throw new Error('Write the goal first.'); const l = data()[floor] ||= []; if (l.filter(g => g.state === 'waiting').length >= MOST) throw new Error(`${MOST} goals are already waiting. Remove one first.`);
  if (l.some(g => g.text === text && ['waiting', 'doing', 'paused'].includes(g.state))) throw new Error('I already have this goal.');
  const g = { id: crypto.randomUUID(), floor, text, words: cut(words, 4000), files: files || [], state: 'waiting', at: Date.now(), agent: '', started: 0, ended: 0, why: '', said: '', back: 0, tries: 0, helpers: [], tokens: 0 }; l.unshift(g);
  const old = l.filter(g => !['waiting', 'doing', 'paused'].includes(g.state)).slice(KEEP); if (old.length) data()[floor] = l.filter(g => !old.includes(g)); save(); return g;
};
exports.remove = id => { const g = pick(id); if (g.state === 'doing') throw new Error('Stop it first.'); data()[g.floor] = L(g.floor).filter(x => x !== g); save(); };
exports.holdAll = floor => { for (const g of floor ? L(floor) : all()) if (['waiting', 'paused'].includes(g.state)) { g.state = 'stopped'; g.why = 'You stopped everything.'; g.back = 0; } save(); };
exports.hold = id => { const g = pick(id); if (g.state !== 'paused') throw new Error('This goal isn’t paused.'); g.state = 'stopped'; g.why = 'You stopped it.'; g.back = 0; save(); };
exports.go = id => { const g = pick(id); if (!['paused', 'stopped', 'failed'].includes(g.state)) throw new Error('There is nothing to continue.'); g.state = g.agent ? 'paused' : 'waiting'; g.back = 0; g.tries = 0; save(); exports.tick(Date.now()); };
// Your answer, or an addition, goes to the conversation that did the work: it still knows everything, and a new one would have to study it all again.
exports.more = (id, text, words = '', files = []) => { // files: what you attached since; it gets only the ones it doesn't have yet
  const g = pick(id); text = cut(text, 6000); if (!text) throw new Error('Write something first.'); if (!g.agent || ['waiting', 'doing'].includes(g.state)) throw new Error('I can’t go on with this goal right now.');
  if (words && words.trim() !== text) text += '\n\nThe owner’s own words: ' + cut(words, 4000); g.more = g.more ? g.more + '\n\n' + text : text; if (g.state !== 'paused') { g.state = 'paused'; g.back = 0; g.tries = 0; } g.why = ''; const extra = files.filter(f => !g.files.includes(f)); g.add = [...(g.add || []), ...extra].slice(-20); g.files = [...g.files, ...extra].slice(-20); save(); return g;
};
const busy = floor => L(floor).some(g => g.state === 'doing');
// Every turn of the goal's session comes through here (server.js, launch): the first one, your messages to it, and going on.
exports.began = agent => { const g = of(agent); if (!g) return; g.state = 'doing'; g.more = ''; g.add = []; g.why = ''; g.back = 0; g.started ||= Date.now(); g.turn = Date.now(); save(); };
exports.ended = (agent, r, extra = {}) => { // r: how the run ended; extra: what the server knows (piece, helpers, tokens)
  const g = of(agent); if (!g) return; g.ended = Date.now(); Object.assign(g, { helpers: (extra.helpers || g.helpers).slice(0, 40), tokens: extra.tokens || g.tokens });
  if (r.ok) { g.state = extra.piece ? 'ready' : 'answered'; g.said = cut(r.text, 4000); g.why = ''; g.tries = 0; }
  else if (r.limited && ++g.tries <= TRIES) { g.state = 'paused'; g.back = Math.max(F.limit()?.until || 0, Date.now() + 5 * MIN) + MIN; g.why = 'Your usage limit is reached.'; }
  else if (r.stopped) { g.state = 'stopped'; g.why = 'You stopped it.'; }
  else { g.state = 'failed'; g.why = cut(r.why, 300) || 'It stopped with a problem.'; F.notice(`${F.name(g.floor)}: I couldn’t finish “${cut(g.text.replace(/\s+/g, ' '), 70)}”. ${g.why}`); } save();
};
const starting = new Set();
exports.tick = now => { // interrupted goals go on, then the oldest waiting one starts
  if (!F.ready() || F.limit()) return;
  for (const [floor, l] of Object.entries(data())) {
    if (starting.has(floor) || busy(floor) || !F.here(floor)) continue; const g = l.find(g => g.state === 'paused'), n = g || l.findLast(g => g.state === 'waiting'); if (!n || g && now < g.back) continue; // the oldest is last
    starting.add(floor); const again = !!n.agent && F.known(n.agent); // a conversation that never got going starts again
    Promise.resolve().then(() => F.launch({ floor, id: again ? n.agent : undefined, text: again ? n.more ? MORE(n.more) : ON : exports.prompt(n.text + (n.more ? `${n.said ? '\n\nThis was worked on before. What was said at the end: ' + n.said : ''}\n\nThe owner answered: ${n.more}` : ''), n.words), files: again ? n.add || [] : n.files, title: n.text, mode: 'auto', begun: a => { n.agent = a; } }))
      .catch(e => { if (n.state !== 'failed') { n.state = 'failed'; n.why = cut(e.message, 300); save(); F.notice(`${F.name(floor)}: I couldn’t start on “${cut(n.text, 70)}”. ${n.why}`); } }).finally(() => starting.delete(floor));
  }
};
exports.view = floor => L(floor).map(({ files, turn, words, more, add, ...g }) => ({ ...g, files: files?.length || 0 }));
exports.current = floor => { const l = L(floor); return l.find(g => g.state === 'doing') || l.find(g => g.state === 'paused') || null; };
exports._test = { HOW, TAIL };

/* ---------- where the manager stands ---------- */
// The room that fits what is really happening: only facts the factory already has, and never a room for show.
//   server: tests or a build are running    board: reading and making a plan    desk: writing    review: something waits for your decision
const CHECK = /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:t|test|tests|build|lint|check|typecheck)(?:[:\w-]*)\b|\b(?:jest|vitest|mocha|pytest|tox|rspec|phpunit|ctest|tsc|eslint)\b|\bnode\s+(?:--test|(?:\.[\\/])?tests?[\\/])|\b(?:go|cargo|dotnet|deno|swift|mix)\s+(?:test|build|check)\b|\b(?:mvnw?|gradlew?|make)\b.*\b(?:test|check|verify|build|package)\b|\bunittest\b/i;
exports.checking = cmd => CHECK.test(String(cmd || ''));
const roomOf = e => !e ? '' : e.cls === 'run' ? exports.checking(e.body) ? 'server' : 'desk' : e.cls === 'edit' ? 'desk' : ['read', 'web', 'plan'].includes(e.cls) ? 'board' : '';
// status and last: the goal's session and its newest step. testing: the next version's tests run. ready: a version waits for you.
exports.room = ({ status = '', last = null, testing = false, ready = false }) => {
  const at = status === 'working' || status === 'thinking' || status === 'waiting', mine = at ? roomOf(last) || 'board' : '';
  if (mine) return mine; if (testing) return 'server'; return ready ? 'review' : '';
};
