// Claude Code runs this when it is about to ask for your approval. It shows the request in the factory and
// waits for your click there. It never decides by itself: no click, no answer, and Claude Code asks as usual.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const HOME = process.env.AGENT_FACTORY_HOME || path.join(os.homedir(), '.agent-factory');
let s = ''; process.stdin.on('data', d => s += d).on('end', () => {
  let e; try { e = JSON.parse(s); } catch { return; }
  const clean = x => String(x || '').replace(/[^\w-]/g, '');
  const note = () => { // factory closed: leave a note, so the hand is up when you open it
    try {
      const dir = path.join(HOME, 'approvals'); if (!clean(e.session_id)) return; fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, clean(e.session_id) + '.json'), JSON.stringify({ at: Date.now(), tool: e.tool_name, agent: clean(e.agent_id) }));
    } catch { }
  };
  let port = Number(process.env.AGENT_FACTORY_PORT); if (!port) try { port = JSON.parse(fs.readFileSync(path.join(HOME, 'running.json'), 'utf8')).port; } catch { }
  if (!port) return note();
  const body = JSON.stringify({ session_id: e.session_id, agent_id: e.agent_id, tool_name: e.tool_name, tool_input: e.tool_input, permission_suggestions: e.permission_suggestions });
  let started = false;
  const req = http.request({ host: '127.0.0.1', port, path: '/hook', method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Factory-Hook': '1', 'Content-Length': Buffer.byteLength(body) } }, res => {
    started = true; let r = ''; res.setEncoding('utf8'); res.on('data', d => r += d).on('error', () => { }).on('end', () => {
      try {
        const d = JSON.parse(r); if (d.behavior !== 'allow' && d.behavior !== 'deny') return;
        process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: d } }));
      } catch { }
    });
  });
  req.on('error', () => { if (!started) note(); }); req.end(body);
});
