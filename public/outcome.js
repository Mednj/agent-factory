// What a finished goal means for you, in plain words: is it done, is it live, and what is left to do. No page code here,
// so the tests can load it. g: the goal (server.js, goalsOf), v: the finished changes of its floor (next.js, view).
export function outcome(g, v) {
  const w = g.where, NOTHING = 'nothing.', say = (look, title, todo, more = '', deploy = false) => ({ look, title, todo, more, deploy });
  if (g.results?.length) { const n = g.results.length; return { ...say('done', n > 1 ? 'Done. Here are your files.' : 'Done. Here is your file.', NOTHING, 'Saved in ' + [...new Set(g.results.map(f => f.folder))].join(' and ')), files: true }; } // a document is finished when it exists: nothing about versions or going live
  if (g.state === 'answered') return say('done', 'Done. Nothing in the project had to change.', NOTHING);
  if (w?.deploy) return w.deploy === 'live' ? say('live', 'Done, and it is live.', NOTHING, w.text) : w.deploy === 'undone' ? say('bad', 'It was live, and you took it back out.', 'nothing. Tell me if you want it again.')
    : w.deploy === 'failed' ? say('bad', 'It was sent out, but there is a problem.', 'open Changes at the top to go back, or tell me to fix it.', w.text) : w.deploy === 'here' ? say('live', 'Done, and it is in your project on this computer.', NOTHING, w.text) : say('busy', 'Done. It is on its way out now.', 'nothing. I am watching it.', w.text);
  if (w?.piece === 'out') return say('bad', 'I made the change, but it is left out and not live.', 'open Changes at the top to try it again, or tell me what you want.', w.text);
  if (!w || !v) return say('done', 'Done.', 'read what I found below.');
  if (w.piece === 'clash') return say('busy', 'The change is made. It is not live yet.', 'nothing now. I am fitting it together with other finished work, and I tell you when it is ready.');
  const n = v.pieces.filter(p => p.state === 'in' && (p.agent ? p.agent !== g.agent : p.title !== g.text)).length, with_ = n ? ` ${n === 1 ? 'Another finished change goes' : `${n} other finished changes go`} live with it.` : '', GO = 'press Deploy to production when you want it live. Or write below what should be different.' + with_;
  if (v.state === 'ready' && v.tests) return say('ready', 'The change is made and tested. It is not live yet.', GO, '', true);
  if (v.state === 'ready' || v.state === 'untested') return say('ready', 'The change is made, but not proven to work. It is not live yet.', GO, v.text, true);
  if (v.state === 'sending') return say('busy', 'Done. It is on its way out now.', 'nothing. I am watching it.');
  if (v.state === 'trouble') return say('bad', 'The change is made, but I am stuck. It is not live.', 'tell me to try again, or ask me what is wrong.', v.text);
  if (v.state === 'fixing') return say('busy', 'The change is made, but the final check found a problem. It is not live yet.', 'nothing now. It is being repaired, and I tell you when it is ready.');
  return say('busy', 'The change is made. It is not live yet.', 'nothing now. I am testing it together with everything else, and I tell you when it is ready.');
}
