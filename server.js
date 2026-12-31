#!/usr/bin/env node
// Agent Factory: watches Claude Code's local session files and serves the game.
// It never writes to Claude's folders. Only your clicks start or continue agents (runner.js).
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const runner = require('./runner'), health = require('./health'), manager = require('./manager'), store = require('./store'), review = require('./review'), team = require('./team'), desk = require('./desk'), staff = require('./staff'), access = require('./access');

const argv = process.argv.slice(2);
const flag = n => argv.includes('--' + n);
const opts = n => argv.flatMap((a, i) => a === '--' + n && argv[i + 1] ? [argv[i + 1]] : []);
const PORT = Number(opts('port')[0] || process.env.FACTORY_PORT || 4747);
const FLOOR_DAYS = Number(opts('days')[0] || 14);        // a project keeps its floor this long
const MIN = 60e3, ASLEEP = 10 * MIN, LEAVES = 60 * MIN;  // finished agents doze, then go home
const PUBLIC = path.join(__dirname, 'public'), versionNow = () => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version; } catch { return ''; } }, VERSION = versionNow();

let roots;
if (flag('demo')) roots = [require('./demo').start(PORT)];
else roots = opts('dir').length ? opts('dir') : [process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')];
// Approval requests (from the hook) and check-ins (from the Claude Desktop extension) land here.
const HOME = flag('demo') ? path.join(roots[0], 'factory') : process.env.AGENT_FACTORY_HOME || path.join(os.homedir(), '.agent-factory');
const projectRoots = roots.map(r => path.join(r, 'projects'));

/* ---------- reading transcripts ---------- */
const EDIT = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const READ = new Set(['Read', 'Glob', 'Grep', 'LS']);
const RUN = new Set(['Bash', 'PowerShell', 'BashOutput', 'KillShell', 'Monitor']);
const WEB = new Set(['WebFetch', 'WebSearch']);
const AGENT = new Set(['Task', 'Agent']);
const PLAN = new Set(['TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'EnterPlanMode']);
const ASK = new Set(['AskUserQuestion', 'ExitPlanMode']);
const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const oneLine = (s, n) => cut(String(s ?? '').replace(/\s+/g, ' ').trim(), n);

function kindOf(n) {
  return EDIT.has(n) ? 'edit' : READ.has(n) ? 'read' : RUN.has(n) ? 'run' : WEB.has(n) ? 'web'
    : AGENT.has(n) ? 'agent' : PLAN.has(n) ? 'plan' : ASK.has(n) ? 'ask' : 'other';
}
function describe(name, i, root) {
  i = i && typeof i === 'object' ? i : {};
  const rel = p => {
    p = String(p || '');
    return root && p.toLowerCase().startsWith(root.toLowerCase()) ? p.slice(root.length).replace(/^[\\/]+/, '') || '.' : p;
  };
  const file = rel(i.file_path || i.notebook_path || i.path);
  let label, body = '';
  switch (name) {
    case 'Edit': label = 'Editing ' + file; body = diff(i.old_string, i.new_string); break;
    case 'MultiEdit': label = 'Editing ' + file; body = (Array.isArray(i.edits) ? i.edits : []).slice(0, 4).map(e => diff(e.old_string, e.new_string)).join('\n'); break;
    case 'Write': label = 'Writing ' + file; body = cut(i.content, 1500).split('\n').map(l => '+ ' + l).join('\n'); break;
    case 'NotebookEdit': label = 'Editing ' + file; body = cut(i.new_source, 1500); break;
    case 'Read': label = 'Reading ' + file; break;
    case 'Glob': label = 'Finding files ' + (i.pattern || ''); break;
    case 'Grep': label = 'Searching for ' + oneLine(i.pattern, 80); break;
    case 'Bash': case 'PowerShell': label = i.description ? oneLine(i.description, 120) : 'Running ' + oneLine(i.command, 90); body = '$ ' + cut(i.command, 1500); break;
    case 'WebFetch': label = 'Opening ' + oneLine(i.url, 120); break;
    case 'WebSearch': label = 'Searching the web: ' + oneLine(i.query, 100); break;
    case 'Task': case 'Agent': label = 'Sent out a helper: ' + oneLine(i.description || i.prompt, 100); break;
    case 'TodoWrite': case 'TaskUpdate': label = 'Updating the task list'; break;
    case 'TaskCreate': label = 'New task: ' + oneLine(i.subject, 100); break;
    case 'AskUserQuestion': label = 'Asking you: ' + oneLine(i.questions?.[0]?.question, 160); body = (i.questions?.[0]?.options || []).map(o => '• ' + o.label).join('\n'); break;
    case 'ExitPlanMode': label = 'Wants you to approve a plan'; body = cut(i.plan, 3000); break;
    default: { const m = /^mcp__(.+?)__(.+)$/.exec(name); label = m ? `${m[1].replace(/_/g, ' ')}: ${m[2].replace(/[_-]/g, ' ')}` : name; }
  }
  return { label, body, file: EDIT.has(name) ? file : '' };
}
function diff(a, b) {
  const f = (s, p) => cut(s, 900).split('\n').slice(0, 14).map(l => p + ' ' + l).join('\n');
  return [a ? f(a, '-') : '', b ? f(b, '+') : ''].filter(Boolean).join('\n');
}
function resultText(c) {
  if (typeof c === 'string') return c;
  return Array.isArray(c) ? c.map(x => x?.type === 'text' ? x.text : x?.type === 'image' ? '[image]' : '').join('\n') : '';
}
function cleanPrompt(t) {
  const cmd = /<command-name>([\s\S]*?)<\/command-name>/.exec(t);
  if (cmd) return cmd[1].trim() + ' ' + (/<command-args>([\s\S]*?)<\/command-args>/.exec(t)?.[1] || '').trim();
  return t.replace(/<(system-reminder|local-command-[a-z]+|ide_[a-z_]+|task-notification|command-[a-z]+)>[\s\S]*?<\/\1>/g, '').trim();
}

const rootCache = new Map();
function projectRoot(cwd) { // sessions in subfolders and git worktrees belong to the main repo's floor
  if (rootCache.has(cwd)) return rootCache.get(cwd);
  let out = cwd.replace(/[\\/]\.claude[\\/]worktrees[\\/].*$/, '');
  try {
    const home = os.homedir();
    for (let d = out; ; d = path.dirname(d)) {
      if (d === home && out !== home) break;
      const g = path.join(d, '.git');
      if (fs.existsSync(g)) {
        out = d;
        if (fs.statSync(g).isFile()) {
          const m = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/m.exec(fs.readFileSync(g, 'utf8'));
          if (m) out = path.normalize(m[1]);
        }
        break;
      }
      if (path.dirname(d) === d) break;
    }
  } catch { }
  rootCache.set(cwd, out);
  return out;
}
const bare = t => t.replace(/\s*Attached files \(read them first\):\n[\s\S]*$/, '').replace(/\s*When you finish, answer with a short summary in plain words[\s\S]*$/, ''); // without what the factory adds
const plain = s => cut(s, 1200).replace(/```[\s\S]*?(```|$)/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '').replace(/^\s*\|?[\s|:-]+\|?\s*$/gm, '').replace(/(\*\*|__|`|~~)/g, '').replace(/\|/g, ' '); // Markdown without its signs
const baseName = p => p.split(/[\\/]/).filter(Boolean).pop() || p;

class Session {
  constructor(file, sub) {
    this.file = file; this.sub = sub; this.offset = 0; this.rest = Buffer.alloc(0);
    this.id = path.basename(file, '.jsonl'); if (sub) this.id = sub.parent + '/' + this.id;
    this.cwd = ''; this.branch = ''; this.model = ''; this.title = ''; this.firstPrompt = '';
    this.events = []; this.seq = 0; this.pending = new Map(); this.tasks = []; this.files = new Map();
    this.tokens = 0; this.usage = new Map(); this.phase = 'thinking'; this.last = 0; this.started = 0; this.tools = 0;
    if (sub) try {
      const m = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
      this.title = m.description || m.name || m.agentType || ''; this.role = m.agentType || '';
    } catch { }
  }
  poll(size) {
    if (size < this.offset) Object.assign(this, new Session(this.file, this.sub)); // rewritten: start over
    if (size === this.offset) return;
    const fd = fs.openSync(this.file, 'r');
    try {
      const buf = Buffer.alloc(1 << 20);
      for (let n; (n = fs.readSync(fd, buf, 0, buf.length, this.offset)) > 0;) {
        this.offset += n;
        let data = Buffer.concat([this.rest, buf.subarray(0, n)]), at = 0, nl;
        while ((nl = data.indexOf(10, at)) >= 0) {
          const line = data.toString('utf8', at, nl); at = nl + 1;
          if (line.trim()) try { this.entry(JSON.parse(line)); } catch { } // the format is internal: skip what we don't know
        }
        this.rest = Buffer.from(data.subarray(at));
      }
    } finally { fs.closeSync(fd); }
  }
  add(ev) { ev.n = ++this.seq; this.events.push(ev); if (this.events.length > 200) this.events.shift(); return ev; }
  entry(e) {
    if (!e || typeof e !== 'object') return;
    if (e.type === 'custom-title' && e.customTitle) { this.title = e.customTitle; this.named = true; }
    if (e.type === 'ai-title' && e.aiTitle && !this.named) this.title = e.aiTitle;
    if (e.isSidechain && !this.sub) return; // older versions mixed helpers into the main file
    const ts = Date.parse(e.timestamp) || this.last;
    if (e.cwd && !this.cwd) this.cwd = e.cwd;
    if (e.gitBranch) this.branch = e.gitBranch;
    if (e.type === 'system' && e.subtype === 'turn_duration') { this.phase = 'done'; this.pending.clear(); }
    if (e.type !== 'user' && e.type !== 'assistant') return;
    if (!this.started) this.started = ts;
    this.last = Math.max(this.last, ts);
    const m = e.message || {}, blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : Array.isArray(m.content) ? m.content : [];
    if (e.type === 'assistant' && (e.isApiErrorMessage || m.model === '<synthetic>')) health.limit(blocks.map(b => b.text || '').join('\n'), ts);
    else if (e.type === 'assistant') health.worked(ts);
    e.type === 'assistant' ? this.assistant(m, blocks, ts) : this.user(e, blocks, ts);
  }
  assistant(m, blocks, ts) {
    if (m.model && !m.model.startsWith('<')) this.model = m.model;
    if (m.usage && m.id) { // one message is split over several lines that repeat its usage
      const t = m.usage.output_tokens || 0, was = this.usage.get(m.id) || 0;
      if (t > was) { this.tokens += t - was; this.usage.set(m.id, t); }
    }
    this.phase = m.stop_reason === 'end_turn' || m.stop_reason === 'stop_sequence' ? 'done' : 'thinking';
    for (const b of blocks) {
      if (b.type === 'text' && b.text?.trim()) {
        this.add({ kind: 'say', ts, text: cut(b.text.trim(), 30000) });
        if (!m.stop_reason) this.phase = 'talking';
      } else if (b.type === 'tool_use') {
        const d = describe(b.name, b.input, this.cwd), kind = kindOf(b.name);
        const ev = this.add({ kind: 'tool', tool: b.name, cls: kind, ts, text: d.label, body: d.body, state: 'run' });
        this.pending.set(b.id, ev); this.tools++; this.phase = 'tool';
        if (d.file) this.files.set(d.file, (this.files.get(d.file) || 0) + 1);
        const i = b.input || {};
        if (b.name === 'TodoWrite' && Array.isArray(i.todos)) this.tasks = i.todos.map(t => ({ text: oneLine(t.content, 160), status: t.status }));
        if (b.name === 'TaskCreate') this.tasks.push({ call: b.id, text: oneLine(i.subject, 160), status: 'pending' });
        if (b.name === 'TaskUpdate') {
          const t = this.tasks.find(t => t.id === String(i.taskId));
          if (t) { if (i.status) t.status = i.status; if (i.subject) t.text = oneLine(i.subject, 160); }
          this.tasks = this.tasks.filter(t => t.status !== 'deleted');
        }
      }
    }
  }
  user(e, blocks, ts) {
    for (const b of blocks) {
      if (b.type === 'tool_result') {
        const ev = this.pending.get(b.tool_use_id), txt = resultText(b.content);
        if (ev) {
          ev.state = b.is_error ? 'fail' : 'ok'; ev.ms = Math.max(0, ts - ev.ts);
          if (ev.cls === 'run' || b.is_error) ev.out = txt.length > 1200 ? '…' + txt.slice(-1200) : txt;
          this.pending.delete(b.tool_use_id);
        }
        const t = this.tasks.find(t => t.call === b.tool_use_id && !t.id);
        if (t) t.id = /#(\w+)/.exec(txt)?.[1];
        this.phase = this.pending.size ? 'tool' : 'thinking';
      } else if (b.type === 'text' && !e.isMeta && !e.isCompactSummary) {
        if (/^\[Request interrupted/.test(b.text || '')) { this.pending.forEach(p => p.state = 'fail'); this.pending.clear(); this.phase = 'done'; this.add({ kind: 'note', ts, text: 'You interrupted this agent' }); continue; }
        const t = cleanPrompt(b.text || ''); if (!t) continue;
        if (!this.firstPrompt) this.firstPrompt = oneLine(bare(t), 140);
        this.pending.clear(); this.phase = 'thinking';
        this.add({ kind: 'prompt', ts, text: cut(t, 4000) });
      }
    }
  }
  request() { return [...requests.values()].find(r => r.session === (this.sub ? this.sub.parent : this.id) && r.agent === (this.sub ? path.basename(this.file, '.jsonl').replace(/^agent-/, '') : '')); }
  asking() { // the step that is waiting for approval, if the hook reported one
    const ap = approvals.get(this.sub ? this.sub.parent + '|' + path.basename(this.file, '.jsonl').replace(/^agent-/, '') : this.id + '|');
    return ap && !this.answersHere && [...this.pending.values()].find(p => p.tool === ap.tool && ap.at >= p.ts - 3000);
  }
  status(now) {
    const quiet = now - this.last, p = [...this.pending.values()].pop();
    if (this.request()) { this.answersHere = true; return 'waiting'; }
    const run = runner.runs.get(this.id);
    if (run?.ended && run.ended >= this.last - 2000) return now - run.ended > ASLEEP ? 'asleep' : 'done';
    if (this.asking()) return quiet > 12 * 60 * MIN ? 'asleep' : 'waiting';
    if (p) {
      if (p.cls === 'ask') return quiet > 12 * 60 * MIN ? 'asleep' : 'waiting';
      // Edits and reads finish instantly, so one that hangs is waiting for approval.
      if ((p.cls === 'edit' || p.cls === 'read') && quiet > 10e3) return quiet > LEAVES ? 'asleep' : 'waiting';
      return quiet > LEAVES ? 'asleep' : 'working';
    }
    if (this.phase === 'done' || (this.phase === 'talking' && quiet > 20e3) || quiet > ASLEEP) return quiet > ASLEEP ? 'asleep' : 'done';
    return 'thinking';
  }
  view(now) {
    const status = this.status(now), req = this.request(), ask = req ? { text: req.label, cls: kindOf(req.tool), ts: req.at } : this.asking(), p = ask || [...this.pending.values()].pop(), lastSay = this.events.findLast?.(e => e.kind === 'say');
    const doing = p ? (status === 'waiting' && p.cls !== 'ask' ? 'Needs your approval: ' : '') + p.text : status === 'thinking' ? 'Thinking…' : status === 'done' || status === 'asleep' ? oneLine(plain(lastSay?.text || 'Finished'), 140) : 'Working…';
    return {
      id: this.id, sub: !!this.sub, parent: this.sub?.parent || null, role: this.role || '',
      title: this.title || this.firstPrompt || (this.sub ? 'Helper' : 'New session'),
      status, doing, cls: p?.cls || (status === 'thinking' ? 'think' : ''), since: p ? p.ts : this.last, started: this.started, exact: !!ask, here: runner.active(this.id), fromHere: runner.runs.has(this.id),
      model: this.model, tokens: this.tokens, tools: this.tools,
      tasks: [this.tasks.filter(t => t.status === 'completed').length, this.tasks.length],
    };
  }
  gone(now) {
    const q = now - this.last, s = this.status(now);
    if (this.sub) return (s === 'done' && q > 45e3) || s === 'asleep';
    return s === 'asleep' && q > LEAVES;
  }
}

/* ---------- Claude chats that check in through the extension ---------- */
class Chat {
  constructor(file) { this.file = file; this.id = 'chat-' + path.basename(file, '.jsonl'); this.offset = 0; this.last = 0; this.reset(); }
  reset() { this.events = []; this.tasks = []; this.files = new Map(); this.started = 0; this.count = 0; }
  poll(size) {
    if (size === this.offset) return; this.reset(); this.offset = size; // small files: read whole
    for (const l of fs.readFileSync(this.file, 'utf8').split('\n')) {
      let c; try { c = JSON.parse(l); } catch { continue; }
      if (!c?.at || !c.project) continue;
      this.started ||= c.at; this.last = c.at; this.now = c; this.project = String(c.project); this.count++;
      if (Array.isArray(c.steps)) this.tasks = c.steps;
      for (const f of c.files || []) this.files.set(f, (this.files.get(f) || 0) + 1);
      this.events.push({ n: this.count, ts: c.at, kind: 'say', text: (c.status === 'needs_approval' ? 'Needs you: ' : c.status === 'finished' ? 'Finished: ' : '') + c.doing });
    }
    this.events = this.events.slice(-200);
  }
  status(now) {
    const q = now - this.last, s = this.now?.status;
    if (s === 'needs_approval') return q > 12 * 60 * MIN ? 'asleep' : 'waiting';
    return q > (s === 'finished' ? ASLEEP : 20 * MIN) ? 'asleep' : s === 'finished' ? 'done' : 'working'; // a chat may stop without saying so
  }
  view(now) {
    const status = this.status(now);
    return { id: this.id, chat: true, sub: false, parent: null, role: '', title: this.now.task, status, doing: this.now.doing, cls: status === 'waiting' ? 'ask' : status === 'working' ? 'other' : '', since: this.last, started: this.started, exact: true, model: '', tokens: 0, tools: this.count, tasks: [this.tasks.filter(t => t.status === 'completed').length, this.tasks.length] };
  }
  gone(now) { return this.status(now) === 'asleep' && now - this.last > LEAVES; }
}

/* ---------- watching the folders ---------- */
const approvals = new Map();  // "session|helper" -> { at, tool }
const sessions = new Map();   // file -> Session, for agents in the office
const floors = new Map();     // project key -> { key, name, path, last }
const headCwd = new Map();    // old file -> cwd, read once
let snapshot = '{"projects":[]}', scanned = false;

function readCwd(file) {
  if (headCwd.has(file)) return headCwd.get(file);
  let cwd = '';
  try {
    const fd = fs.openSync(file, 'r'), b = Buffer.alloc(1 << 17), n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd);
    const m = /"cwd":("(?:[^"\\]|\\.)*")/.exec(b.toString('utf8', 0, n)); if (m) cwd = JSON.parse(m[1]);
  } catch { }
  headCwd.set(file, cwd); return cwd;
}
function floorFor(cwd, last) {
  const p = projectRoot(cwd), key = Buffer.from(process.platform === 'win32' ? p.toLowerCase() : p).toString('base64url');
  let f = floors.get(key); if (!f) floors.set(key, f = { key, name: baseName(p), path: p, last: 0 });
  f.last = Math.max(f.last, last); return f;
}
// Floors you removed: only hidden. Their files, chats, board and level stay, and they come back when you say so.
const removed = () => store.get('removed', {}), isRemoved = f => Object.hasOwn(removed(), f.key);
function bringBack(key) { const r = removed(); if (!Object.hasOwn(r, key)) return false; delete r[key]; store.save('removed'); return true; }
const ls = d => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
function* transcripts() {
  for (const root of projectRoots) for (const dir of ls(root)) if (dir.isDirectory()) {
    const pd = path.join(root, dir.name);
    for (const f of ls(pd)) {
      if (f.isFile() && f.name.endsWith('.jsonl') && !f.name.startsWith('agent-')) yield [path.join(pd, f.name), null];
      else if (f.isDirectory()) yield* helpers(path.join(pd, f.name, 'subagents'), f.name, 0);
    }
  }
}
function* helpers(d, parent, depth) {
  for (const f of ls(d)) {
    if (f.isFile() && /^agent-.*\.jsonl$/.test(f.name)) yield [path.join(d, f.name), { parent }];
    else if (f.isDirectory() && depth < 3) yield* helpers(path.join(d, f.name), parent, depth + 1);
  }
}
// Approval requests that hooks are holding open, until you click or answer in Claude Code.
const requests = new Map();
function hold(e, res) {
  const session = String(e.session_id || ''), agent = String(e.agent_id || ''), tool = String(e.tool_name || ''), input = e.tool_input ?? {};
  const same = JSON.stringify([session, agent, tool, input]); let r = [...requests.values()].find(r => r.same === same);
  if (!r) {
    const cwd = [...sessions.values()].find(s => s.id === session)?.cwd || '', d = describe(tool, input, cwd);
    r = { id: crypto.randomUUID(), same, session, agent, tool, input, at: Date.now(), label: d.label, waiting: new Set(), suggest: (Array.isArray(e.permission_suggestions) ? e.permission_suggestions : []).filter(s => s?.type === 'addRules' && s.behavior === 'allow' && Array.isArray(s.rules)) }; requests.set(r.id, r);
  }
  r.waiting.add(res); if (permit(r)) return; res.on('close', () => { r.waiting.delete(res); if (!r.waiting.size) requests.delete(r.id); soon(); }); soon();
}
const homeOf = id => [...sessions.values()].find(s => s.id === id)?.floor?.key || runner.runs.get(id)?.floor || '';
function permit(r) { // full access: you gave it, so the request is approved in your name and logged
  if (r.tool === 'AskUserQuestion' || r.tool === 'ExitPlanMode') return false; const floor = homeOf(r.session), why = access.why(r.session, floor); if (!why) return false;
  access.note({ agent: r.session, floor, name: floorName(floor), why, tool: r.tool, label: r.label, detail: cut(typeof r.input.command === 'string' ? r.input.command : r.input.file_path || r.input.url || JSON.stringify(r.input), 600) });
  requests.delete(r.id); for (const w of r.waiting) w.end(JSON.stringify({ behavior: 'allow' })); soon(); return true;
}
function card(r) { // show the whole request, never a shortened one: this is what your click approves
  if (!r) return null; const i = r.input, q = r.tool === 'AskUserQuestion' && Array.isArray(i.questions) ? i.questions : null;
  const where = { session: 'for this agent', localSettings: 'in this project', projectSettings: 'in this project, for everyone who uses it', userSettings: 'in all your projects' };
  return { id: r.id, tool: r.tool, label: r.label, always: r.suggest.map(s => s.rules.map(x => x.toolName + (x.ruleContent ? `(${x.ruleContent})` : '')).join(', ') + ' ' + (where[s.destination] || '')).join('; '), questions: q, detail: q ? '' : ['Bash', 'PowerShell'].includes(r.tool) && typeof i.command === 'string' ? i.command + (Object.keys(i).some(k => !['command', 'description'].includes(k)) ? '\n\n' + JSON.stringify({ ...i, command: undefined, description: undefined }) : '') : r.tool === 'ExitPlanMode' && i.plan ? String(i.plan) : JSON.stringify(i, null, 2).replace(/\\n/g, '\n') };
}
const notices = [];
const notice = (text, kind) => { notices.push({ id: crypto.randomUUID(), text: cut(text, 500), kind }); if (notices.length > 5) notices.shift(); soon(); };
// proves an order comes from your factory window. It is kept in your factory folder so a bookmark keeps working after a restart.
// Delete the file `key` there to get a new one (every window then has to be opened once more from start).
function lastingKey() {
  const f = path.join(HOME, 'key');
  try { const k = fs.readFileSync(f, 'utf8').trim(); if (/^[0-9a-f]{48}$/.test(k)) return k; } catch { }
  const k = crypto.randomBytes(24).toString('hex'); try { fs.mkdirSync(HOME, { recursive: true }); fs.writeFileSync(f, k, { mode: 0o600 }); } catch { } return k;
}
const KEY = process.env.FACTORY_KEY || (flag('demo') ? crypto.randomBytes(24).toString('hex') : lastingKey()); delete process.env.FACTORY_KEY;
function real(floor) { // a floor that can take orders
  if (flag('demo')) throw new Error('These are demo agents. Close the demo and open start to give real orders.');
  const f = [...floors.values()].find(f => f.key === floor); if (!f?.path) throw new Error('I don’t know this project’s folder yet. Open it once with Claude Code first.'); return f;
}

const floorName = k => [...floors.values()].find(f => f.key === k)?.name || 'A project';
// Every job started here goes through this: picture of the files, run, picture again for the review desk.
async function launch({ floor, text, mode, model, effort, files, title, done, id, cwd }) {
  const f = real(floor), resume = !!id, words = text; id ||= crypto.randomUUID(); runner.check({ mode, model, effort }); let dirs; ({ text, dirs } = desk.attach(text, files)); if (!runner.ready()) throw new Error('Claude Code isn’t installed as a command on this computer, so I can’t start agents from here.'); if (runner.active(id) || preparing.has(id)) throw new Error('This agent is still busy.');
  preparing.set(id, floor); try { await review.begin(floor, id, cut(oneLine(title || words || 'Look at my files', 200), 160), cwd || f.path); } finally { preparing.delete(id); }
  try {
    if (mode === 'auto' && access.why(id, floor)) mode = 'default'; // Claude's own checks would still block steps you allowed
    const kept = desk.remember(id, { dirs, mode, model: model || '', effort: effort || '' });
    runner.run({ id, cwd: cwd || f.path, text: String(text), mode, model, effort, dirs: kept.dirs, resume, done: r => {
      finishing.set(id, floor); if (!done && !r.ok && !r.stopped && !r.limited) notice('An agent stopped with a problem: ' + (r.why || 'no details given')); if (r.ok) team.earn(floor, 10, 'turns');
      review.end(id).finally(() => { finishing.delete(id); done?.(r); if (!r.limited && (r.ok || r.stopped)) next(id); soon(); });
    } }); runner.runs.get(id).floor = floor;
  } catch (e) { review.end(id); throw e; } return id;
}
// Messages you write while an agent is busy wait here and go out when it finishes its turn.
const queues = new Map();
function next(id) { const q = queues.get(id); if (!q?.length) return; const m = q.shift(); if (!q.length) queues.delete(id); launch({ id, ...m }).catch(e => { queues.set(id, [m, ...(queues.get(id) || [])]); notice('A waiting message wasn’t sent: ' + e.message); }); }
const preparing = new Map(), finishing = new Map();
const busyFloor = k => [...preparing.values(), ...finishing.values()].includes(k) || ['running'].includes(boosts.get(k)?.state) || [...sessions.values()].some(s => s.floor?.key === k && runner.active(s.id)) || [...runner.runs].some(([, r]) => !r.ended && r.floor === k);

/* ---------- boost: one agent that keeps going, round after round ---------- */
const boosts = new Map(), HOURS = 36e5, MOST = 60; // floor key -> boost; MOST rounds, whatever happens
const boostText = b => b.round > 1 ? `Continue in boost mode. Goal: ${b.goal}\nDo the next most useful step. If nothing useful is left, end your message with BOOST-DONE.`
  : `You are in boost mode: you work on this project round after round until the goal is reached. Goal: ${b.goal}
Rules: work in small steps that are each finished and tested. If this is a git repository, first create and use a branch named boost/${new Date().toISOString().slice(0, 10)} and never change the main branch. Don't push, publish, deploy, send anything or delete files you didn't create. End each turn with one sentence about what you did. If nothing useful is left, end your message with BOOST-DONE.`;
function round(b) {
  b.round++; b.state = 'running'; b.back = 0;
  const extra = (queues.get(b.id) || []).map(m => desk.attach(m.text, m.files)); queues.delete(b.id); const kept = desk.remember(b.id, { dirs: [...(b.dirs || []), ...extra.flatMap(x => x.dirs)], mode: b.mode, model: b.model || '', effort: b.effort || '' });
  const mode = b.mode === 'auto' && access.why(b.id, b.floor) ? 'default' : b.mode;
  runner.run({ id: b.id, cwd: b.cwd, text: boostText(b) + extra.map(x => '\n\nA message from me: ' + x.text).join(''), mode, model: b.model, effort: b.effort, dirs: kept.dirs, resume: b.round > 1, done: async r => {
    if (r.ok) team.earn(b.floor, 15, 'rounds'); await review.end(b.id, b.state === 'running' && r.ok); if (b.state !== 'running') return; b.bad = r.ok ? 0 : b.bad + 1;
    if (r.stopped) endBoost(b, 'You stopped it.');
    else if (r.limited) { const l = health.state.limit; if (b.resume && l?.until) { b.state = 'paused'; b.back = l.until + 60e3; } else endBoost(b, 'It used everything up to your usage limit.'); }
    else if (/BOOST-DONE\W*$/.test(r.text)) endBoost(b, 'The goal is reached.');
    else if (b.bad > 1) endBoost(b, 'It ran into a problem twice: ' + cut(r.why, 200));
    else if (b.until === 'hour' && Date.now() - b.at > HOURS) endBoost(b, 'The hour is over.');
    else if ((b.until === 'rounds' && b.round >= 3) || b.round >= MOST) endBoost(b, `It finished ${b.round} rounds.`);
    else setTimeout(() => { if (b.state === 'running') try { round(b); } catch (e) { endBoost(b, e.message); } }, 2500);
    soon();
  } }); runner.runs.get(b.id).floor = b.floor;
}
function endBoost(b, why) { b.state = 'ended'; b.why = why; if (runner.active(b.id)) runner.stop(b.id); else review.end(b.id); const f = [...floors.values()].find(f => f.key === b.floor); notice(`Boost on ${f?.name || 'a project'} ended. ${why}`); }
function wakeBoosts(now) { for (const b of boosts.values()) if (b.state === 'paused' && now >= b.back) try { round(b); } catch (e) { endBoost(b, e.message); } }

const opened = new Map(); // agents from the last days that you look up again
function byId(id) {
  const s = [...sessions.values()].find(s => s.id === id); if (s) { opened.delete(id); return s; } if (!/^[\w-]+$/.test(id || '')) return null;
  for (const [file, sub] of transcripts()) if (!sub && path.basename(file, '.jsonl') === id) { let o = opened.get(id); if (!o) { if (opened.size > 20) opened.clear(); opened.set(id, o = new Session(file, null)); } try { o.poll(fs.statSync(file).size); } catch { return null; } if (!o.cwd) return null; o.floor = floorFor(o.cwd, o.last); return o; } return null;
}
const known = k => { if (![...floors.values()].some(f => f.key === k)) throw new Error('I don’t know this project.'); return k; };
const ACTIONS = {
  hello: () => ({}),
  task_add: ({ floor, text, mode, model, effort, files }) => { runner.check({ mode, model, effort }); desk.attach('', files); return team.add(known(floor), text, { mode, model, effort, files }); }, task_remove: ({ id }) => (team.remove(id), {}), task_first: ({ id }) => (team.first(id), {}), task_again: ({ id }) => (team.again(id), {}), task_done: ({ id }) => (team.done(id), {}),
  async task_start({ id }) { await team.start(id); return {}; }, board_auto: ({ floor, on }) => (real(floor), team.auto(floor, on === true), {}),
  night({ on, ...p }) { if (on) { (p.floors || []).forEach(real); team.plan(p); } else team.cancel(); return {}; },
  async review({ id, what, message }) { const r = await review.act(id, what, message); if (what !== 'redo') { team.count('reviews'); team.did('review'); } return r; },
  theme: ({ floor, theme }) => (team.setTheme(floor === '#ceo' ? floor : known(floor), theme), {}), party: () => (team.count('party'), {}),
  async brief({ floor }) { const f = real(floor); const t = manager.write(f.key, f.path, health.limit); soon(); return { brief: await t }; },
  async boost({ floor, text, mode, until, resume, model, effort, files }) {
    const f = real(floor); if (!String(text || '').trim()) throw new Error('Write a goal for the boost.');
    if (['running', 'paused'].includes(boosts.get(f.key)?.state)) throw new Error('This floor is already boosted.');
    if (!['limit', 'hour', 'rounds', 'night'].includes(until)) throw new Error('Choose when the boost should stop.');
    runner.check({ mode, model, effort }); const got = desk.attach(cut(String(text).trim(), 4000), files);
    const b = { model, effort, dirs: got.dirs, floor: f.key, cwd: f.path, id: crypto.randomUUID(), goal: got.text, mode, until, resume: !!resume, round: 0, bad: 0, at: Date.now(), state: 'running', why: '', back: 0 };
    boosts.set(f.key, b); try { await review.begin(f.key, b.id, 'Boost: ' + oneLine(b.goal, 120), f.path); if (b.state === 'running') round(b); } catch (e) { boosts.delete(f.key); throw e; } return { id: b.id };
  },
  unboost({ floor }) { const b = boosts.get(floor); if (b) endBoost(b, 'You stopped it.'); return {}; },
  async broadcast({ list, text, mode, model, effort, files }) {
    if (!Array.isArray(list) || !list.length || list.length > 8) throw new Error('Choose between 1 and 8 projects.'); if (!String(text || '').trim()) throw new Error('Write what the agents should do.');
    list.forEach(real); return { ids: await Promise.all(list.map(floor => launch({ floor, text, mode, model, effort, files }))) };
  },
  stopall({ floor }) {
    let n = 0; for (const b of boosts.values()) if (!floor || b.floor === floor) { if (['running', 'paused'].includes(b.state)) endBoost(b, 'You stopped it.'); }
    for (const [id, r] of runner.runs) if (!r.ended && !r.stopped && (!floor || [...sessions.values()].find(s => s.id === id)?.floor?.key === floor)) { runner.stop(id); n++; } return { stopped: n };
  },
  folder({ floor }) { const f = real(floor), c = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open'; spawn(c, [f.path], { stdio: 'ignore', detached: true }).on('error', e => notice(e.message)).unref(); return {}; },
  terminal({ floor }) { runner.window([], real(floor).path); return {}; },
  signin() { runner.window(['auth', 'login'], os.homedir()); return {}; },
  async check() { await health.check(); return {}; },
  autostart({ on }) { health.autostart(on === true); return {}; },
  decide({ request, allow, message, answers, always }) {
    const r = requests.get(request); if (!r) throw new Error('That request was already answered.');
    const d = allow === true ? { behavior: 'allow' } : { behavior: 'deny', message: cut(message, 2000) || 'The user refused this step.' };
    if (allow === true && answers && r.tool === 'AskUserQuestion') d.updatedInput = { ...r.input, answers };
    if (allow === true && always === true && r.suggest.length) d.updatedPermissions = r.suggest;
    requests.delete(r.id); for (const w of r.waiting) w.end(JSON.stringify(d)); return {};
  },
  async start({ floor, text, mode, model, effort, files }) {
    real(floor);
    if (!String(text || '').trim() && !files?.length) throw new Error('Write what the agent should do.');
    return { id: await launch({ floor, text, mode, model, effort, files }) };
  },
  async message({ id, text, mode, model, effort, files }) {
    if (flag('demo')) throw new Error('These are demo agents. Close the demo and open start to give real orders.');
    const s = byId(id); if (!s || !(s instanceof Session) || s.sub) throw new Error('This agent can’t take messages from here.');
    if (!String(text || '').trim() && !files?.length) throw new Error('Write a message first.');
    const m = { floor: s.floor.key, cwd: s.cwd, text, mode, model, effort, files, title: text || s.title };
    if (runner.active(id) || preparing.has(id) || finishing.has(id)) { runner.check(m); desk.attach('', files); const q = queues.get(id) || []; if (q.length >= 10) throw new Error('10 messages are already waiting.'); queues.set(id, [...q, m]); return { waiting: true }; }
    if (!['done', 'asleep'].includes(s.status(Date.now()))) throw new Error('This agent is working in Claude Code itself. Wait until it has finished its turn.');
    await launch({ id, ...m }); return {};
  },
  unqueue({ id, n }) { const q = queues.get(id); q?.splice(n, 1); if (!q?.length) queues.delete(id); return {}; }, sendnow({ id }) { if (runner.active(id)) throw new Error('It goes out when this turn ends.'); next(id); return {}; },
  browse: ({ path: p }) => desk.browse(p), async open_folder({ path: p, name, git, clone }) { // a new floor: an existing folder, a new one, or a copy from GitHub
    if (flag('demo')) throw new Error('This is the demo. Open the factory with start to add your own projects.'); let d = p; if (clone) d = await staff.clone(clone, path.resolve(p)); const made = desk.folder(d, name); if (name && git) await staff.repo(made).catch(e => notice(e.message)); rootCache.delete(made); const { key } = floorFor(made, Date.now()); bringBack(key); return { floor: key };
  },
  remove_floor({ floor }) {
    const f = [...floors.values()].find(f => f.key === known(floor)), n = team.night(); if (n.active && n.floors.includes(floor)) throw new Error('The night shift is working on this floor. End it first.');
    if (busyFloor(floor) || boosts.get(floor)?.state === 'paused' || manager.busy.has(floor)) throw new Error('Someone is still working for you on this floor. Stop them first, or wait until they finish.');
    removed()[floor] = { name: f.name, path: f.path, at: Date.now() }; store.save('removed'); team.leave(floor); access.set('floor', floor, false);
    const given = access.view().agents; for (const s of sessions.values()) if (s.floor === f && given[s.id]) access.set('agent', s.id, false); return { name: f.name };
  },
  restore_floor({ floor }) {
    const r = Object.hasOwn(removed(), floor) && removed()[floor]; if (!r) throw new Error('This floor is already back.');
    if (![...floors.values()].some(f => f.key === floor)) { // unused for so long that nothing else keeps it open
      if (!r.path) throw new Error('This floor only came from a Claude chat. It can come back when a chat checks in for it again.'); if (!fs.existsSync(r.path)) throw new Error('Its folder is no longer at ' + r.path); floorFor(desk.folder(r.path), Date.now());
    } bringBack(floor); return { floor };
  },
  fire({ id }) { // the conversation goes to the drawer; nothing in the project changes
    if (flag('demo')) throw new Error('Demo agents have a permanent contract.'); const s = byId(id); if (!s || s.sub) throw new Error('This agent already left.'); if (runner.active(id) || preparing.has(id) || finishing.has(id) || !['done', 'asleep'].includes(s.status(Date.now())) && !(s instanceof Chat)) throw new Error('This agent is still working. Stop it first.');
    if ([...boosts.values()].some(b => b.id === id && ['running', 'paused'].includes(b.state))) throw new Error('This agent is boosted. Stop the boost first.');
    const c = staff.fire({ id: s.id, file: s.file, chat: s instanceof Chat }, { title: s.view(Date.now()).title, floor: s.floor?.key, name: s.floor?.name }); sessions.delete(s.file); opened.delete(id); queues.delete(id); team.count('fired'); return { id: c.id, title: c.title };
  },
  fire_done({ floor }) { const l = [...sessions.values()].filter(s => s.floor?.key === floor && !s.sub && !s.gone(Date.now()) && ['done', 'asleep'].includes(s.status(Date.now()))); let n = 0; for (const s of l) try { ACTIONS.fire({ id: s.id }); n++; } catch { } if (!n && l.length) throw new Error('I couldn’t let anyone go. Try them one by one.'); return { fired: n }; },
  rehire({ id }) { const c = staff.rehire(id); bringBack(c.floor); return { agent: c.agent, floor: c.floor }; }, forget({ id }) { staff.forget(id); return {}; },
  access({ scope, key, on, how }) {
    if (flag('demo')) throw new Error('The red button only works in the real factory. Open it with start.'); if (scope === 'floor') known(key); if (scope === 'agent') { const s = byId(key); if (!s || s instanceof Chat) throw new Error('This agent can’t get access from here.'); }
    access.set(scope, key, on === true, how); if (on === true) for (const r of [...requests.values()]) permit(r); return {};
  },
  buy: ({ item, floor }) => (team.buy(item, known(floor)), {}), mission: ({ what, extra }) => (team.did(what, extra), {}), claim() { return { got: team.claim() };
  },
  stop({ id }) { runner.stop(id); return {}; },
};
function readBody(req, max, cb) { let b = [], n = 0; req.on('data', d => { n += d.length; if (n > max) req.destroy(); else b.push(d); }).on('end', () => { let j; try { j = JSON.parse(Buffer.concat(b).toString('utf8')); } catch { } cb(j && typeof j === 'object' ? j : null); }); }
function post(req, res, p) {
  const say = (code, o) => res.writeHead(code, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify(o));
  // Other websites can't set these headers without the permission this server never gives.
  if (p === '/hook' && req.headers['x-factory-hook'] === '1' && !req.headers.origin) return readBody(req, 20e6, e => e ? hold(e, res) : say(400, {}));
  const act = p.startsWith('/act/') && Object.hasOwn(ACTIONS, p.slice(5)) && ACTIONS[p.slice(5)], key = Buffer.from(String(req.headers['x-factory-key'] || ''));
  if (!act && p !== '/upload') return say(404, { error: 'Unknown action' });
  if (req.headers.origin !== `http://${req.headers.host}` || key.length !== KEY.length || !crypto.timingSafeEqual(key, Buffer.from(KEY))) return say(403, { error: 'This window can only watch. Open the factory with start to give orders.' });
  if (p === '/upload') { if (flag('demo')) return say(400, { error: 'These are demo agents, so files stay with you.' }); let n = ''; try { n = decodeURIComponent(req.headers['x-file-name'] || ''); } catch { } return void desk.receive(req, n).then(d => say(200, d), e => say(400, { error: e.message })); }
  readBody(req, 2e5, async b => { try { say(200, await act(b || {})); } catch (e) { say(400, { error: e.message }); } soon(); });
}
let queued = false; const soon = () => { if (!queued) { queued = true; setTimeout(() => { queued = false; try { scan(); } catch { } }, 60); } };
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
function scanHome(now) {
  approvals.clear();
  for (const f of ls(path.join(HOME, 'approvals'))) if (f.name.endsWith('.json')) try {
    const a = JSON.parse(fs.readFileSync(path.join(HOME, 'approvals', f.name), 'utf8')); approvals.set(f.name.slice(0, -5) + '|' + (a.agent || ''), a);
  } catch { }
  for (const f of ls(path.join(HOME, 'checkins'))) if (f.name.endsWith('.jsonl')) try {
    const file = path.join(HOME, 'checkins', f.name), st = fs.statSync(file); if (now - st.mtimeMs > FLOOR_DAYS * 864e5) continue;
    let s = sessions.get(file); if (!s) sessions.set(file, s = new Chat(file)); s.poll(st.size); if (!s.project) continue;
    const key = norm(s.project) || 'project'; // same name as a local project: same floor
    let fl = [...floors.values()].find(x => norm(x.name) === key);
    if (!fl && Object.values(removed()).some(r => r.path && norm(r.name) === key)) continue; // its project is removed: don't open a second floor for the chat
    if (!fl) floors.set('chat-' + key, fl = { key: 'chat-' + Buffer.from(key).toString('base64url'), name: s.project, path: '', last: 0 });
    fl.last = Math.max(fl.last, s.last); s.floor = fl;
  } catch { }
}
const boostView = b => b && { id: b.id, state: b.state, goal: b.goal, round: b.round, until: b.until, resume: b.resume, at: b.at, back: b.back, why: b.why };
const DEMO_BOOST = (f, live) => { const s = f.name === 'web-shop' && live.find(s => s.floor === f && /paging/.test(s.title)); return s ? { id: s.id, state: 'running', goal: 'Make the orders page fast, with tests', round: 4, until: 'limit', resume: true, at: s.started, back: 0, why: '' } : undefined; };
const DEMO_HEALTH = now => ({ cli: true, signedIn: true, signInEnds: 0, hook: true, autostart: false, limit: flag('demo-limit') ? { name: '5-hour', until: now - now % MIN + 97 * MIN, text: '', at: now - now % MIN } : null, windows: { five_hour: { pct: 62, until: Math.ceil(now / 18e6) * 18e6 }, seven_day: { pct: 31, until: Math.ceil(now / 6048e5) * 6048e5 } } });
function tokensToday(now) { const d = new Date(now).setHours(0, 0, 0, 0); let n = 0; for (const s of sessions.values()) if (s.tokens && s.last >= d) n += s.tokens; return Math.round(n / 100) * 100; }
const titles = new Map(); // what older sessions were about, from the end of their files
function titleOf(file, size) {
  const k = file + size; if (titles.has(k)) return titles.get(k); let t = '';
  try { const n = Math.min(size, 1 << 18), b = Buffer.alloc(n), fd = fs.openSync(file, 'r'); fs.readSync(fd, b, 0, n, size - n); const s = b.toString('utf8'); let m; const re = /"(?:customTitle|aiTitle)":("(?:[^"\\]|\\.)*")/g; while ((m = re.exec(s))) t = JSON.parse(m[1]); if (!t) { fs.readSync(fd, b, 0, n, 0); for (const l of b.toString('utf8').split('\n').slice(0, 30)) { try { const e = JSON.parse(l); if (e.type === 'user' && !e.isMeta) { const c = typeof e.message.content === 'string' ? e.message.content : resultText(e.message.content); t = oneLine(bare(cleanPrompt(c)), 100); if (t) break; } } catch { } } } fs.closeSync(fd); } catch { }
  titles.set(k, t); return t;
}
const endings = new Map(); // the last thing an older session said: usually its own summary of the work
function lastWords(file, size) {
  const k = file + size; if (endings.has(k)) return endings.get(k); let t = '';
  try { const n = Math.min(size, 1 << 18), b = Buffer.alloc(n), fd = fs.openSync(file, 'r'); fs.readSync(fd, b, 0, n, size - n); fs.closeSync(fd); const l = b.toString('utf8').split('\n'); for (let i = l.length - 1; i >= 0 && !t; i--) { if (!l[i].includes('"assistant"')) continue; try { const e = JSON.parse(l[i]), c = e.message?.content; if (e.type !== 'assistant' || e.isSidechain || e.isApiErrorMessage || e.message?.model === '<synthetic>') continue; t = (typeof c === 'string' ? c : Array.isArray(c) ? c.filter(x => x.type === 'text').map(x => x.text).join('\n') : '').trim(); } catch { } } } catch { }
  if (endings.size > 500) endings.clear(); endings.set(k, t); return t;
}
function lastFinished(recent, now) { // the newest piece of work on a floor that ended, with what the agent said about it
  for (const r of recent.slice(0, 8)) {
    const s = sessions.get(r.file), st = s?.status(now); if (s && !['done', 'asleep'].includes(st)) continue;
    const words = s ? s.events.findLast(e => e.kind === 'say')?.text || '' : lastWords(r.file, r.size), title = s?.title || s?.firstPrompt || titleOf(r.file, r.size);
    if (words || title) return { id: path.basename(r.file, '.jsonl'), at: s?.last || r.at, title: oneLine(title || 'A session', 140), said: oneLine(plain(words), 600) };
  } return null;
}
async function floorDetail(key) {
  const f = [...floors.values()].find(f => f.key === key); if (!f) return null; const now = Date.now(), recent = [];
  for (const [file, sub] of transcripts()) if (!sub) try { const st = fs.statSync(file); if (now - st.mtimeMs < FLOOR_DAYS * 864e5) { const cwd = sessions.get(file)?.cwd || readCwd(file); if (cwd && floorFor(cwd, 0) === f) recent.push({ at: st.mtimeMs, file, size: st.size }); } } catch { }
  recent.sort((a, b) => b.at - a.at);
  const work = [...sessions.values()].filter(s => s.floor === f && s.events.length && !s.gone(now) && !s.sub).map(s => ({ ...s.view(now), files: [...s.files.keys()].slice(-5), now: s.tasks.find(t => t.status === 'in_progress')?.text || '' }));
  return { key, name: f.name, path: f.path, last: f.last, facts: flag('demo') ? { about: 'A small online shop used for this demo: customers browse products, fill a cart and follow their orders.', stack: ['Node.js', 'Docker'], branch: 'main', commits: [{ at: now - 42 * MIN, text: 'Fix the cart total on mobile' }], dirty: 3, github: '' } : f.path && fs.existsSync(f.path) ? await manager.facts(f.path) : null, brief: manager.brief(key), briefing: manager.busy.has(key), boost: boostView(boosts.get(key)), board: team.board(key), reviews: review.of(key), level: team.level(key), theme: team.theme(key), access: access.floor(key), recent: recent.slice(0, 15).map(r => ({ id: path.basename(r.file, '.jsonl'), at: r.at, title: sessions.get(r.file)?.title || titleOf(r.file, r.size) })).filter(r => r.title), done: lastFinished(recent, now), work };
}
function scan() {
  const now = Date.now();
  for (const [file, sub] of transcripts()) {
    let st; try { st = fs.statSync(file); } catch { continue; }
    const age = now - st.mtimeMs;
    if (age > FLOOR_DAYS * 864e5) continue;
    if (age < LEAVES + MIN || sessions.has(file)) {
      let s = sessions.get(file); if (!s) sessions.set(file, s = new Session(file, sub));
      try { s.poll(st.size); } catch { }
      if (s.cwd) s.floor = floorFor(s.cwd, s.last);
      if (age > 2 * LEAVES && s.gone(now)) sessions.delete(file);
    } else if (!sub) { const cwd = readCwd(file); if (cwd) floorFor(cwd, st.mtimeMs); }
  }
  for (const f of desk.folders()) if (fs.existsSync(f.path)) floorFor(f.path, f.at);
  scanHome(now); wakeBoosts(now); if (!flag('demo')) team.tick(now); team.crowd([...sessions.values()].filter(s => s.floor && !s.sub && ['working', 'thinking'].includes(s.status(now))).length);
  for (const file of sessions.keys()) if (!fs.existsSync(file)) sessions.delete(file);
  for (const r of requests.values()) { // answered in Claude Code itself: the step has moved on
    const s = [...sessions.values()].find(s => s.request?.() === r); if (!s) continue;
    if ([...s.pending.values()].some(p => p.tool === r.tool && p.ts <= r.at + 3000)) r.seen = true;
    else if (r.seen || s.last > r.at + 1500) { requests.delete(r.id); for (const w of r.waiting) w.end('{}'); }
  }
  const live = [...sessions.values()].filter(s => s.floor && s.events.length && !s.gone(now));
  const out = {
    version: VERSION, demo: flag('demo'), canRun: runner.ready(), health: flag('demo') ? DEMO_HEALTH(now) : health.view(now), today: tokensToday(now), night: team.night(), trophies: team.cabinet().filter(t => t.at).map(t => t.id), ceoTheme: team.theme('#ceo'), access: access.all(), coins: team.coins(), missions: team.missions(), notices, found: projectRoots.some(r => fs.existsSync(r)), watching: projectRoots,
    removed: Object.entries(removed()).map(([key, r]) => ({ key, name: r.name, path: r.path, at: r.at })).sort((a, b) => b.at - a.at),
    projects: [...floors.values()].filter(f => !isRemoved(f)).sort((a, b) => b.last - a.last).map(f => ({
      key: f.key, name: f.name, path: f.path, last: f.last, board: team.counts(f.key), level: team.level(f.key), theme: team.theme(f.key), things: team.things(f.key), access: access.floor(f.key), reviews: review.waiting(f.key), briefing: manager.busy.has(f.key), boost: flag('demo') ? DEMO_BOOST(f, live) : boostView(boosts.get(f.key)),
      agents: live.filter(s => s.floor === f).sort((a, b) => a.started - b.started).map(s => s.view(now)),
    })),
  };
  const js = JSON.stringify(out);
  if (js !== snapshot) { snapshot = js; for (const r of clients) r.write(`data: ${js}\n\n`); }
  scanned = true;
}
function loop() { try { scan(); } catch (e) { console.error(e.message); } setTimeout(loop, 1000); }

/* ---------- web server, this computer only ---------- */
const clients = new Set();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(0));
const server = http.createServer({ requestTimeout: 0 }, (req, res) => {
  // Your sessions are private: refuse other sites that point their name at this port.
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) { res.writeHead(403).end(); return; }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
  const u = new URL(req.url, 'http://localhost');
  if (req.method === 'POST') return post(req, res, u.pathname);
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }
  if (u.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    if (scanned) res.write(`data: ${snapshot}\n\n`);
    clients.add(res); req.on('close', () => clients.delete(res)); return;
  }
  const json = p => Promise.resolve().then(p).then(d => res.writeHead(200, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify(d)), e => res.writeHead(404, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify({ error: e.message })));
  if (u.pathname === '/review') return json(() => review.show(u.searchParams.get('id')));
  if (u.pathname === '/nights') return json(() => team.nights());
  if (u.pathname === '/trophies') return json(() => team.cabinet());
  if (u.pathname === '/former') return json(() => staff.former());
  if (u.pathname === '/access') return json(() => ({ ...access.view(), log: access.log() }));
  if (u.pathname === '/shop') return json(() => team.shop());
  const cwdOf = () => { const f = [...floors.values()].find(f => f.key === u.searchParams.get('floor')); if (!f?.path) throw new Error('No folder'); return f.path; };
  if (u.pathname === '/files') return json(() => desk.find(cwdOf(), u.searchParams.get('q')));
  if (u.pathname === '/commands') return json(() => desk.commands(cwdOf()));
  if (u.pathname === '/floor') {
    floorDetail(u.searchParams.get('key')).then(d => res.writeHead(d ? 200 : 404, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify(d || {}))).catch(e => res.writeHead(500).end('{}')); return;
  }
  if (u.pathname === '/agent') {
    const s = byId(u.searchParams.get('id'));
    if (!s) { res.writeHead(404).end('{}'); return; }
    res.writeHead(200, { 'Content-Type': TYPES['.json'] });
    res.end(JSON.stringify({ ...s.view(Date.now()), ask: s.request ? card(s.request()) : null, review: review.forAgent(s.id), used: (({ mode, model, effort }) => ({ mode, model, effort }))(desk.about(s.id)), access: access.until(s.id, s.floor?.key), accessBy: access.why(s.id, s.floor?.key), queue: (queues.get(s.id) || []).map(m => ({ text: m.text, files: m.files?.length || 0 })), floor: s.floor?.key, branch: s.branch || '', cwd: s.cwd || '', taskList: s.tasks.map(({ text, status }) => ({ text, status })), files: [...s.files].reverse().slice(0, 40), events: s.events }));
    return;
  }
  const f = path.join(PUBLIC, path.normalize(u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname)));
  if (!f.startsWith(PUBLIC + path.sep) || !TYPES[path.extname(f)]) { res.writeHead(404).end(); return; }
  fs.readFile(f, (e, b) => e ? res.writeHead(404).end() : res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] }).end(b));
});
setInterval(() => { for (const r of clients) r.write(': hi\n\n'); }, 20e3).unref();

const url = `http://localhost:${PORT}`;
const home = `${url}/#key=${KEY}`; // the page keeps the key and hides it from the address
function openBrowser(home) {
  if (!flag('open')) return;
  const [c, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', home]] : process.platform === 'darwin' ? ['open', [home]] : ['xdg-open', [home]];
  spawn(c, a, { stdio: 'ignore', detached: true }).on('error', () => { }).unref();
}
server.on('error', e => {
  if (e.code === 'EADDRINUSE') { console.log(`Port ${PORT} is already in use, so the factory is probably already running: ${url}`); openBrowser(flag('demo') ? url : home); setTimeout(() => process.exit(0), 500); }
  else { console.error(e.message); process.exit(1); }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Agent Factory is open at ${url}${flag('demo') ? '  (demo agents)' : ''}`);
  console.log('Watching: ' + projectRoots.join(', ') + '\nClose this window to stop it.');
  console.log(`If the buttons are missing, open this link instead: ${home}`);
  store.init(HOME); desk.init(HOME, roots); staff.init(HOME);
  team.init({ launch, busy: busyFloor, boost: p => ACTIONS.boost(p).catch(e => notice(e.message)), boostOf: k => boosts.get(k), unboost: k => { const b = boosts.get(k); if (b) endBoost(b, 'The night was over.'); }, limit: () => health.view(Date.now()).limit, tokens: () => [...sessions.values()].reduce((n, s) => n + (s.tokens || 0), 0), notice, name: floorName }); team.recover();
  if (!flag('demo')) {
    try { const mine = fs.readFileSync(path.join(__dirname, 'connect', 'hook.js')), copy = path.join(HOME, 'hook.js'); if (fs.existsSync(copy) && !fs.readFileSync(copy).equals(mine)) fs.writeFileSync(copy, mine); } catch { } // keep the connected hook up to date
    manager.init(HOME); runner.init({ home: HOME, port: PORT, onChange: soon, notice, onLimit: health.limit, onInit: desk.learn }, () => health.init({ cfg: roots[0], home: HOME, changed: soon }));
    const f = path.join(HOME, 'running.json'); fs.writeFileSync(f, JSON.stringify({ port: PORT }));
  }
  loop(); openBrowser(home);
  // `.deployed` is written by launch.js when it installs a new commit from the stable branch, so that counts as an update too.
  const build = () => { const v = versionNow(); let d = ''; try { d = fs.readFileSync(path.join(__dirname, '.deployed'), 'utf8').trim(); } catch { } return v && v + (d ? ' ' + d.slice(0, 7) : ''); }, BUILD = build();
  let seen = ''; if (process.env.FACTORY_SUPERVISED) setInterval(() => { // updated on disk: start again with the new version, but never while someone works
    const v = build(); if (!v || v === BUILD) { seen = ''; return; } if (seen !== v) { seen = v; return; }
    if ([...runner.runs.values()].some(r => !r.ended) || preparing.size || finishing.size || [...boosts.values()].some(b => ['running', 'paused'].includes(b.state)) || team.night().active) return; console.log(`Updating to version ${v}.`); process.exit(75);
  }, 15e3).unref();
});
