// Claude Code runs this before every step of an agent started from the factory, and the factory's rules (policy.js)
// answer: allow, ask you, deny, or no opinion. A deny here stops the step whatever the agent's permission mode or settings
// say. If the factory can't be reached, the step is denied: without the rules, nothing is checked.
const http = require('http');
let s = ''; process.stdin.on('data', d => s += d).on('end', () => {
  let e; try { e = JSON.parse(s); } catch { return; }
  const out = d => process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', ...d } }));
  const fail = why => out({ permissionDecision: 'deny', permissionDecisionReason: 'Agent Factory couldn’t check this step against its rules (' + why + '), so it was stopped. Tell the user.' });
  const port = Number(process.env.AGENT_FACTORY_PORT); if (!port) return fail('no factory');
  const body = JSON.stringify({ session_id: e.session_id, agent_id: e.agent_id, tool_name: e.tool_name, tool_input: e.tool_input, cwd: e.cwd, permission_mode: e.permission_mode });
  const req = http.request({ host: '127.0.0.1', port, path: '/guard', method: 'POST', timeout: 20e3, headers: { 'Content-Type': 'application/json', 'X-Factory-Hook': '1', 'Content-Length': Buffer.byteLength(body) } }, res => {
    let r = ''; res.setEncoding('utf8'); res.on('data', d => r += d).on('error', () => fail('no answer')).on('end', () => {
      let d; try { d = JSON.parse(r); } catch { return fail('unreadable answer'); } if (res.statusCode !== 200) return fail(d.error || 'error ' + res.statusCode);
      if (!['allow', 'ask', 'deny'].includes(d.permissionDecision)) return; // no rule about this step: Claude Code decides as usual
      out({ permissionDecision: d.permissionDecision, permissionDecisionReason: String(d.permissionDecisionReason || ''), ...(d.updatedInput ? { updatedInput: d.updatedInput } : {}) });
    });
  });
  req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', x => fail(x.message)); req.end(body);
});
