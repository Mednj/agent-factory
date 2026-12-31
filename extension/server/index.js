// MCP server (stdio, no dependencies). Its one tool saves a check-in to a local file that the factory reads.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const DIR = path.join(process.env.AGENT_FACTORY_HOME || path.join(os.homedir(), '.agent-factory'), 'checkins');
const cut = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const INSTRUCTIONS = `Agent Factory is the user's game that shows each project as a floor and each Claude chat as an agent at a desk. Use check_in so the user can see this chat there.
Check in when you start multi-step work on one of the user's projects, when you move to a new stage, right before you ask the user to approve or decide something (status needs_approval), and when you finish (status finished). When work resumes after the user answers, check in again with status working.
A handful of check-ins per task is enough. Skip it for plain questions and small talk. If a check-in fails, carry on with the task.`;
const TOOL = {
  name: 'check_in', title: 'Check in to the factory',
  description: 'Show or update this chat as an agent in the user\'s Agent Factory. Saves a short status to a file on the user\'s computer; it changes nothing in the project. The first call returns an agent id: pass it in later calls from the same chat.',
  inputSchema: {
    type: 'object', required: ['project', 'task', 'status', 'doing'], properties: {
      project: { type: 'string', description: 'The project\'s folder or repository name, e.g. "my-app". Same name = same floor.' },
      task: { type: 'string', description: 'What this chat is working on, in 2 to 5 words.' },
      status: { type: 'string', enum: ['working', 'needs_approval', 'finished'] },
      doing: { type: 'string', description: 'One short sentence: the current step, the question for the user, or the result.' },
      agent: { type: 'string', description: 'The id returned by this chat\'s first check-in. Leave out on the first.' },
      steps: { type: 'array', description: 'Optional plan. Replaces the earlier one.', items: { type: 'object', required: ['text', 'status'], properties: { text: { type: 'string' }, status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] } } } },
      files: { type: 'array', description: 'Optional: files changed since the last check-in.', items: { type: 'string' } },
    },
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
};
function checkIn(a) {
  if (!cut(a.project, 80) || !cut(a.task, 80)) throw new Error('project and task are required');
  if (!TOOL.inputSchema.properties.status.enum.includes(a.status)) throw new Error('status must be working, needs_approval or finished');
  const id = /^[a-f0-9]{8}$/.test(a.agent || '') ? a.agent : crypto.randomBytes(4).toString('hex');
  const rec = { at: Date.now(), project: cut(a.project, 80), task: cut(a.task, 80), status: a.status, doing: cut(a.doing, 400) };
  if (Array.isArray(a.steps)) rec.steps = a.steps.slice(0, 30).map(s => ({ text: cut(s?.text, 160), status: ['in_progress', 'completed'].includes(s?.status) ? s.status : 'pending' }));
  if (Array.isArray(a.files)) rec.files = a.files.slice(0, 40).map(f => cut(f, 200));
  fs.mkdirSync(DIR, { recursive: true }); fs.appendFileSync(path.join(DIR, id + '.jsonl'), JSON.stringify(rec) + '\n');
  return `Checked in. Agent id: ${id}`;
}
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
function handle(m) {
  if (m.id === undefined) return; // notifications need no answer
  const ok = result => send({ id: m.id, result });
  if (m.method === 'initialize') return ok({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'agent-factory', version: '1.0.0' }, instructions: INSTRUCTIONS });
  if (m.method === 'ping') return ok({});
  if (m.method === 'tools/list') return ok({ tools: [TOOL] });
  if (m.method === 'tools/call' && m.params?.name === 'check_in') {
    try { return ok({ content: [{ type: 'text', text: checkIn(m.params.arguments || {}) }] }); }
    catch (e) { return ok({ content: [{ type: 'text', text: 'Check-in not saved: ' + e.message }], isError: true }); }
  }
  send({ id: m.id, error: { code: -32601, message: 'Unknown method' } });
}
let buf = ''; process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) try { handle(JSON.parse(l)); } catch { } } });
process.stdin.on('end', () => process.exit(0));
