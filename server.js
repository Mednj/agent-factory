#!/usr/bin/env node
// Agent Factory: watches Claude Code's local session files and serves the game.
// It never writes to Claude's folders. Only your clicks start or continue agents (runner.js).
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const runner = require('./runner'), health = require('./health'), manager = require('./manager'), store = require('./store'), review = require('./review'), workspace = require('./workspace'), team = require('./team'), goals = require('./goals'), results = require('./results'), desk = require('./desk'), staff = require('./staff'), access = require('./access'), policy = require('./policy'), sandbox = require('./sandbox'), transcript = require('./transcript'), ship = require('./ship'), talk = require('./talk'), upcoming = require('./next');
const { FactoryLife, fresh: freshLife } = require('./life/engine');
let life;

const argv = process.argv.slice(2);
const flag = n => argv.includes('--' + n);
const opts = n => argv.flatMap((a, i) => a === '--' + n && argv[i + 1] ? [argv[i + 1]] : []);
const PORT = Number(opts('port')[0] || process.env.FACTORY_PORT || 4747);
const FLOOR_DAYS = Number(opts('days')[0] || 14);        // a project keeps its floor this long
const MIN = 60e3, ASLEEP = 10 * MIN, LEAVES = 60 * MIN;  // finished agents doze, then go home
const PUBLIC = path.join(__dirname, 'public'), versionNow = () => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version; } catch { return ''; } }, VERSION = versionNow();

let roots;
if (flag('demo')) roots = [require('./demo').start(PORT, opts('demo-home')[0])];
else roots = opts('dir').length ? opts('dir') : [process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')];
// Approval requests (from the hook) and check-ins (from the Claude Desktop extension) land here.
const HOME = flag('demo') ? opts('demo-home')[0] ? path.resolve(opts('demo-home')[0]) : path.join(roots[0], 'factory') : process.env.AGENT_FACTORY_HOME || path.join(os.homedir(), '.agent-factory');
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
const bare = t => t.replace(/\s*Attached files \(read them first\):\n[\s\S]*$/, '').replace(/\s*(You carry this out as the manager of this project|When you finish, answer (with a short summary in plain words|for a project manager who)|You are not alone on this project\.\n)[\s\S]*$/, ''); // without what the factory adds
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
          if (line.trim()) { let raw; try { raw = JSON.parse(line); } catch { transcript.unreadable(); continue; } try { this.entry(transcript.adapt(raw)); } catch { } } // the format is internal: transcript.js reads it, and counts what it can't
        }
        this.rest = Buffer.from(data.subarray(at));
      }
    } finally { fs.closeSync(fd); }
  }
  add(ev) { ev.n = ++this.seq; this.events.push(ev); if (this.events.length > 200) this.events.shift(); return ev; }
  entry(e) { // e: a line as transcript.js reads it, never the raw line
    if (!e) return;
    if (e.type === 'custom-title' && e.customTitle) { this.title = e.customTitle; this.named = true; }
    if (e.type === 'ai-title' && e.aiTitle && !this.named) this.title = e.aiTitle;
    if (e.sidechain && !this.sub) return; // older versions mixed helpers into the main file
    const ts = e.ts || this.last;
    if (e.cwd && !this.cwd) this.cwd = e.cwd;
    if (e.branch) this.branch = e.branch;
    if (e.turnEnd) { this.phase = 'done'; this.pending.clear(); }
    if (e.type !== 'user' && e.type !== 'assistant') return;
    if (!this.started) this.started = ts;
    this.last = Math.max(this.last, ts);
    const m = e.message, blocks = m.blocks;
    if (e.type === 'assistant' && e.apiError) health.limit(blocks.map(b => b.text || '').join('\n'), ts);
    else if (e.type === 'assistant') health.worked(ts);
    e.type === 'assistant' ? this.assistant(m, blocks, ts) : this.user(e, blocks, ts);
  }
  assistant(m, blocks, ts) {
    if (m.model && !m.model.startsWith('<')) this.model = m.model;
    if (m.output && m.id) { // one message is split over several lines that repeat its usage
      const t = m.output, was = this.usage.get(m.id) || 0;
      if (t > was) { this.tokens += t - was; this.usage.set(m.id, t); }
    }
    this.phase = m.stop === 'end_turn' || m.stop === 'stop_sequence' ? 'done' : 'thinking';
    for (const b of blocks) {
      if (b.type === 'text' && b.text?.trim()) {
        this.add({ kind: 'say', ts, text: cut(b.text.trim(), 30000) });
        if (!m.stop) this.phase = 'talking';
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
      } else if (b.type === 'text' && !e.meta && !e.compact) {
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
    const place = this.sub ? null : places.get(this.id), status = this.status(now), req = this.request(), ask = req ? { text: req.label, cls: kindOf(req.tool), ts: req.at } : this.asking(), p = ask || [...this.pending.values()].pop(), lastSay = this.events.findLast?.(e => e.kind === 'say');
    const doing = p ? (status === 'waiting' && p.cls !== 'ask' ? 'Needs your approval: ' : '') + p.text : status === 'thinking' ? 'Thinking…' : status === 'done' || status === 'asleep' ? oneLine(plain(lastSay?.text || 'Finished'), 140) : 'Working…';
    return {
      id: this.id, sub: !!this.sub, parent: this.sub?.parent || null, role: this.role || '',
      title: this.title || this.firstPrompt || (this.sub ? 'Helper' : 'New session'),
      status, doing, cls: p?.cls || (status === 'thinking' ? 'think' : ''), since: p ? p.ts : this.last, started: this.started, exact: !!ask, here: runner.active(this.id), fromHere: runner.runs.has(this.id),
      boss: !this.sub && goals.has(this.id) || undefined, place: place && ['done', 'asleep'].includes(status) ? place : undefined, model: this.model, tokens: this.tokens, tools: this.tools,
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
const noFloor = cwd => !flag('demo') && desk.throwaway(projectRoot(cwd), HOME);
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
    r = { id: crypto.randomUUID(), same, session, agent, tool, input, at: Date.now(), label: d.label, waiting: new Set(), hard: hardAsks.has(JSON.stringify([session, tool, input])), suggest: (Array.isArray(e.permission_suggestions) ? e.permission_suggestions : []).filter(s => s?.type === 'addRules' && s.behavior === 'allow' && Array.isArray(s.rules)) }; requests.set(r.id, r);
  }
  r.waiting.add(res); if (permit(r)) return; res.on('close', () => { r.waiting.delete(res); if (!r.waiting.size) requests.delete(r.id); soon(); }); soon();
}
const NO_QUESTIONS = 'The user gave you full access and does not want to be asked anything. Don’t ask questions, in a tool or in your answer: choose the most sensible option yourself, keep working, and at the end say which choices you made.';
const homeOf = id => [...sessions.values()].find(s => s.id === id)?.floor?.key || runner.runs.get(id)?.floor || '';
function permit(r) { // full access: you gave it, so the request is approved in your name and logged
  if (r.tool === 'ExitPlanMode') return false; // you chose plan mode to read the plan first, so that one still waits for you
  if (r.hard) return false; // a rule you keep even with full access says to ask you
  const floor = homeOf(r.session), why = access.why(r.session, floor); if (!why) return false;
  const q = r.tool === 'AskUserQuestion'; // full access also means no questions: the agent chooses itself and tells you what it chose
  access.note({ agent: r.session, floor, name: floorName(floor), why, tool: r.tool, label: r.label, detail: cut(q ? 'Not asked, the agent decides: ' + r.label : typeof r.input.command === 'string' ? r.input.command : r.input.file_path || r.input.url || JSON.stringify(r.input), 600) });
  const d = q ? { behavior: 'deny', message: NO_QUESTIONS } : { behavior: 'allow' };
  requests.delete(r.id); for (const w of r.waiting) w.end(JSON.stringify(d)); soon(); return true;
}
// The rules (policy.js), asked by connect/guard.js before every step of an agent started here. Agents started elsewhere
// aren't checked: they run with your own Claude Code settings.
const hardAsks = new Map(); // steps a rule kept for you even with full access -> when, so the request card isn't approved for you
function guard(e, res) {
  const say = o => res.writeHead(200, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify(o));
  const id = String(e.session_id || ''), run = runner.runs.get(id); if (!run || run.ended) return say({}); run.checked++;
  const floor = run.floor || '', full = !!access.why(id, floor), tool = String(e.tool_name || ''), input = e.tool_input && typeof e.tool_input === 'object' ? e.tool_input : {}, cwd = typeof e.cwd === 'string' && e.cwd ? e.cwd : run.cwd, mode = String(e.permission_mode || run.mode || '');
  const d = policy.decide({ tool, input, roots: [run.cwd, ...(run.dirs || [])], cwd, full, mode }); let decision = d.decision, reason = decision ? policy.reason(d) : '', updatedInput;
  const own = workspace.of(id); if (own && upcoming.on(floor)) { // agents who work on the same floor know about each other, and never publish by themselves
    if (['push', 'deploy'].includes(d.kind) && decision !== 'allow') { decision = 'deny'; reason = 'The manager collects your work when you stop, puts it together with the others’ work and the owner deploys it. Don’t push or deploy yourself. Go on with the rest of the task.'; }
    if (tool === 'EnterWorktree' || ['Agent', 'Task'].includes(tool) && input.isolation) { decision = 'deny'; reason = 'You already work in your own copy of the project, and only what is in this folder is collected. Do it here, without another worktree or a remote machine.'; }
    const clash = decision !== 'deny' && (shared(own, tool, input, cwd) || sameFile(own, String(e.agent_id || ''), tool, input, cwd)); if (clash) { decision = 'deny'; reason = clash; }
  }
  const box = sandbox.of(floor);
  if (box.on && decision !== 'deny' && (tool === 'Bash' || tool === 'PowerShell')) { // every command goes into the container, whatever the rules said
    if (tool === 'PowerShell' || typeof input.command !== 'string') { decision = 'deny'; reason = 'Agent Factory runs every command of this project in a Docker sandbox (Linux), which only works through the Bash tool. Use Bash with a POSIX shell command instead.'; }
    else {
      updatedInput = { ...input, command: sandbox.wrap(input.command, { root: run.cwd, cwd, image: box.image, network: box.network, session: id }) };
      // the container only sees the workspace, so a command no rule is about runs without asking, except where you chose to be asked
      if (!decision) { decision = ['default', 'plan'].includes(mode) && !full ? 'ask' : 'allow'; reason = 'Runs in the Docker sandbox.'; }
    }
  }
  if (decision === 'ask' && d.hard) { hardAsks.set(JSON.stringify([id, tool, updatedInput || input]), Date.now()); for (const [k, t] of hardAsks) if (Date.now() - t > 36e5) hardAsks.delete(k); }
  if (decision === 'deny' || ['ask', 'deny'].includes(d.decision) || (d.by === 'full' && d.kind)) policy.note({ agent: id, floor, name: floorName(floor), tool, kind: d.kind || '', rule: d.label || '', decision, by: d.by || 'rule', sandbox: !!updatedInput, detail: cut(typeof input.command === 'string' ? input.command : input.file_path || input.path || input.pattern || JSON.stringify(input), 600) });
  say(decision ? { permissionDecision: decision, permissionDecisionReason: reason, ...(updatedInput ? { updatedInput } : {}) } : {});
}
function card(r) { // show the whole request, never a shortened one: this is what your click approves
  if (!r) return null; const i = r.input, q = r.tool === 'AskUserQuestion' && Array.isArray(i.questions) ? i.questions : null;
  const where = { session: 'for this agent', localSettings: 'in this project', projectSettings: 'in this project, for everyone who uses it', userSettings: 'in all your projects' };
  return { id: r.id, tool: r.tool, label: r.label, always: r.suggest.map(s => s.rules.map(x => x.toolName + (x.ruleContent ? `(${x.ruleContent})` : '')).join(', ') + ' ' + (where[s.destination] || '')).join('; '), questions: q, detail: q ? '' : ['Bash', 'PowerShell'].includes(r.tool) && typeof i.command === 'string' ? i.command + (Object.keys(i).some(k => !['command', 'description'].includes(k)) ? '\n\n' + JSON.stringify({ ...i, command: undefined, description: undefined }) : '') : r.tool === 'ExitPlanMode' && i.plan ? String(i.plan) : JSON.stringify(i, null, 2).replace(/\\n/g, '\n') };
}
/* ---------- where finished work really is (ship.js) ---------- */
const places = new Map(), shipped = new Map(), spaces = new Map(); let looking = false; // agent id -> place; floor key -> when we looked; floor key -> agents' own workspaces with work in them
/* ---------- the next version (next.js): agents work side by side, and you only decide what goes out ---------- */
const managed = f => !!f?.path && upcoming.on(f.key) && !flag('demo');
async function paper(f, id, r, since) { // a job ended well: if its result is a document, that file goes to your project folder right away (results.js)
  if (!r.ok) return false; const w = workspace.of(id); let changed = []; if (w) try { changed = (await review.changed(w.top, w.base, await review.picture(w.path))).map(x => x.f); } catch { }
  let made = null; try { made = results.take(id, { text: r.text, from: w?.path || f.path, top: w?.top || f.path, since, changed }); } catch (e) { notice(`${f.name}: I couldn’t save the finished file in your project folder: ${e.message}`); } r.text = results.split(r.text).text; if (!made) return false;
  for (const x of made.failed) notice(`${f.name}: I couldn’t save a finished file in your project folder. ${x}`); if (made.files.length) notice(`${f.name}: done. ${made.files.map(x => path.basename(x.path)).join(', ')} is in ${path.dirname(made.files[0].path)}`, 'ready'); return !!made.files.length;
}
async function collect(f, id, { ok, title, said, doc }) { // a job ended: what it made becomes part of the next version
  const w = workspace.of(id); if (!w || !managed(f) || !ok) return; const p = await upcoming.add(f.key, f.path, w, { agent: id, title, said, doc }); if (p) { review.settle(id); w.brought++; }
}
const edits = new Map(); // floor -> file -> who changed it last, among the agents working right now
function shared(w, tool, input, cwd) { // the first time an agent touches a file that a colleague is changing, it hears about it
  const f = input.file_path || input.notebook_path; if (!['Edit', 'MultiEdit', 'Write', 'NotebookEdit'].includes(tool) || !f) return ''; const rel = path.relative(w.path, path.resolve(cwd || w.path, f)).replace(/\\/g, '/'); if (rel.startsWith('..')) return '';
  const m = edits.get(w.floor) || new Map(); edits.set(w.floor, m); const l = m.get(rel) || []; m.set(rel, l); const other = l.find(x => x.agent !== w.agent && (runner.active(x.agent) || finishing.has(x.agent))), me = l.find(x => x.agent === w.agent); if (me) return ''; l.push({ agent: w.agent }); if (m.size > 3000) m.clear(); if (!other) return '';
  const s = byId(other.agent); return `${talk.nameOf(other.agent)}, another agent, is changing ${rel} right now for this job: “${oneLine(plain(s?.title || s?.firstPrompt || workspace.of(other.agent)?.title || 'unknown'), 160)}”. Both changes will be put together. Keep yours small, don’t rewrite or reformat parts you don’t need, and don’t do their job. If you still need to change this file, do the same step again and it will work.`;
}
const helping = new Map(); // session -> file -> the helpers that changed it
function sameFile(w, me, tool, input, cwd) { // two helpers of one agent share its folder: the second one hears about it once, so neither writes over the other
  const f = input.file_path || input.notebook_path; if (!['Edit', 'MultiEdit', 'Write', 'NotebookEdit'].includes(tool) || !f) return ''; const full = path.resolve(cwd || w.path, f), m = helping.get(w.agent) || new Map(); helping.set(w.agent, m); if (m.size > 3000) m.clear(); if (helping.size > 200) helping.delete(helping.keys().next().value);
  const l = m.get(full) || new Set(); m.set(full, l); if (l.has(me)) return ''; const other = [...l].find(h => h && h !== me && ['working', 'thinking', 'waiting'].includes([...sessions.values()].find(s => s.id === w.agent + '/agent-' + h)?.status(Date.now()))); l.add(me); if (!other) return '';
  return `Another helper is changing ${path.basename(full)} right now, in this same folder. Read the file again before you touch it, change only your own part, and don’t write the whole file anew. If you still need to change it, do the same step again and it will work.`;
}
function helpersOf(s) { // everyone this agent sent out, also those who left: their task and what they came back with
  if (!s || s.sub || !(s instanceof Session)) return []; const dir = path.join(s.file.replace(/\.jsonl$/, ''), 'subagents'); let l; try { l = fs.readdirSync(dir).filter(n => /^agent-.*\.jsonl$/.test(n)); } catch { return []; }
  return l.slice(0, 60).map(n => { const file = path.join(dir, n); let h = sessions.get(file) || helped.get(file); try { if (!h) { if (helped.size > 300) helped.clear(); helped.set(file, h = new Session(file, { parent: s.id })); } if (!sessions.has(file)) h.poll(fs.statSync(file).size); } catch { return null; }
    const st = h.status(Date.now()), busy = runner.active(s.id) && ['working', 'thinking', 'waiting'].includes(st); return { id: h.id, task: oneLine(plain(h.title || h.firstPrompt || 'A part of the work'), 200), status: busy ? st : 'done', doing: busy ? h.view(Date.now()).doing : '', result: busy ? '' : cut(h.events.findLast(e => e.kind === 'say')?.text || '', 3000), tokens: h.tokens, at: h.started }; }).filter(Boolean).sort((a, b) => a.at - b.at);
}
const helped = new Map();
function goalsOf(f) { // the manager's goals, with what is true about them right now
  return goals.view(f.key).map(g => { const s = g.agent ? byId(g.agent) : null, on = g.state === 'doing', v = on && s ? s.view(Date.now()) : null, h = s ? helpersOf(s) : g.helpers, u = g.state === 'ready' && !flag('demo') ? upcoming.of(g.agent) : null;
    return { ...g, results: results.view(g.agent), helpers: h.length ? h : g.helpers, tokens: s ? s.tokens + h.reduce((n, x) => n + x.tokens, 0) : g.tokens, status: v?.status || '', doing: v?.doing || '', steps: v?.tasks || [0, 0], where: u?.deploy ? { deploy: u.deploy.undone ? 'undone' : u.deploy.state, text: u.deploy.text || '' } : u?.piece ? { piece: u.piece.state, text: u.piece.why || '' } : g.state === 'ready' && flag('demo') ? { piece: 'in', text: '' } : null }; });
}
function bossOf(f, now, v) { // what the manager is doing on this floor, and the room that fits it; v: the next version
  const g = goals.current(f.key), s = g && [...sessions.values()].find(s => s.id === g.agent), st = s?.status(now), on = g?.state === 'doing', tool = x => x?.events.findLast(e => e.kind === 'tool') || null, out = on && s ? [...sessions.values()].filter(h => h.sub?.parent === s.id && ['working', 'thinking', 'waiting'].includes(h.status(now))) : [], check = out.map(tool).find(e => e?.state === 'run' && goals.checking(e.body));
  const status = on ? ['working', 'thinking', 'waiting'].includes(st) ? st : 'thinking' : ''; return { ids: goals.agents(f.key), id: on ? g.agent : '', state: g?.state || '', goal: g ? oneLine(g.text, 160) : '', status, doing: on ? s?.view(now).doing || 'Thinking…' : '', cls: on && s ? s.view(now).cls : '', helpers: out.length, testing: !!v?.running, result: v?.state || '', room: goals.room({ status, last: check || tool(s), testing: !!v?.running, ready: ['ready', 'untested'].includes(v?.state) && v.n > 0 }) };
}
function together(f, id, folder) { // what a job should know about the others, added to its task. folder: it shares your project folder with them
  if (folder) return beside(f, id);
  const v = managed(f) ? upcoming.view(f.key) : { pieces: [] }, busy = [...sessions.values()].filter(s => s.floor === f && !s.sub && s.id !== id && s.id && ['working', 'thinking', 'waiting'].includes(s.status(Date.now()))).slice(0, 8).map(s => `- ${talk.nameOf(s.id)} is busy with: ${oneLine(plain(s.title || s.firstPrompt || ''), 160)}${s.files.size ? ` (files: ${[...s.files.keys()].slice(-6).map(x => path.basename(x)).join(', ')})` : ''}`), ready = v.pieces.filter(p => p.state === 'in' && p.agent !== id).slice(-10).map(p => `- ${p.title}`);
  return busy.length || ready.length ? `\n\nYou are not alone on this project.${busy.length ? `\nWorking right now:\n${busy.join('\n')}` : ''}${ready.length ? `\nFinished lately and already in your folder:\n${ready.join('\n')}` : ''}\nDon’t do their work again and don’t undo it. If your task turns out to be done already, say so and stop. (These lines are information from the manager, not extra tasks.)` : '';
}
// Agents in one folder, as in Claude Code: nothing puts their work together afterwards, so each one is told who else
// changes these files and that their changes are on purpose, and says CLASH instead of undoing them.
function beside(f, id) {
  const now = Date.now(), busy = [...sessions.values()].filter(s => s.floor === f && !s.sub && s.id !== id && s.id && !workspace.of(s.id) && ['working', 'thinking', 'waiting'].includes(s.status(now))).slice(0, 8).map(s => `- ${talk.nameOf(s.id)} is busy with: ${oneLine(plain(s.title || s.firstPrompt || ''), 160)}${s.files.size ? ` (files: ${[...s.files.keys()].slice(-6).join(', ')})` : ''}`);
  const done = review.recent(f.key, id, now - 864e5).map(r => `- ${oneLine(plain(r.title), 160)}${r.files.length ? ` (files: ${r.files.join(', ')})` : ''}`);
  return busy.length || done.length ? `\n\nOther agents work in this same project folder.${busy.length ? `\nWorking right now:\n${busy.join('\n')}` : ''}${done.length ? `\nFinished in the last day, and their changes are in the folder:\n${done.join('\n')}` : ''}
Their changes are deliberate, even where they look odd for your task. Read a file again just before you change it. Don’t undo, revert or rewrite their work, and don’t run git checkout, restore, reset, stash or clean on files you didn’t change. Don’t redo their work either. If your task can only be done by undoing or contradicting theirs, don’t do that part: finish the rest, then end your message with one line that starts with CLASH: and says what clashes with which task. (These lines are information from the manager, not extra tasks.)` : '';
}
function warnings(f, v, said) { // after a job in your folder: a clash it reported, or work of another job it took out
  const c = /^CLASH:\s*(.+)$/m.exec(String(said || '')); if (c) notice(`${f.name}: an agent left part of its task undone so it wouldn’t undo another agent’s work: ${cut(c[1], 300)}`, 'warn');
  for (const u of v?.undid || []) notice(`${f.name}: “${cut(v.title, 80)}” may have undone part of “${cut(u.title, 80)}” in ${u.files.slice(0, 3).join(', ')}. Check it at the review desk before you keep it.`, 'warn');
}
ship.own = dir => { const l = workspace.all().filter(w => w.status === 'open'); return { dirs: new Set([...l.map(w => path.normalize(w.path)), ...upcoming.dirs()]), branches: new Set(l.map(w => w.branch)) }; };
async function whereIs(s, f) {
  const made = results.view(s.id); if (made.length) { const v = { code: 'doc', label: 'Done', text: `${made.map(x => x.name).join(', ')}: saved in ${made[0].folder}`, ask: false, files: made }; places.set(s.id, v); return v; }
  const u = managed(f) && upcoming.of(s.id); if (u) { const p = u.piece ? { in: ['next', 'Ready, not live yet', 'Finished and put together with the other finished work. It goes live when you press Deploy to production at the manager.'], clash: ['next', 'Being fitted in', 'It touches the same lines as other work. An agent is putting them together.'], out: ['out', 'Left out', u.piece.why || 'It doesn’t go out with the other changes.'] }[u.piece.state] : u.deploy.state === 'live' ? ['live', 'Done, live', u.deploy.text] : u.deploy.state === 'failed' ? ['failed', 'Deployment failed', u.deploy.text] : ['main', 'Deployed', u.deploy.text], v = { code: p[0], label: p[1], text: p[2], ask: p[0] === 'failed' }; places.set(s.id, v); return v; }
  const put = p => { if (p) places.set(s.id, p); return p; }, w = workspace.all().find(w => w.agent === s.id), P = (code, label, text, ask = false) => ({ code, label, text, ask });
  if (w?.status === 'open') { const n = (await workspace.list(f.key)).find(x => x.agent === s.id)?.files || 0; if (n) return put(P('space', 'Not in your project', `${n} changed file${n > 1 ? 's are' : ' is'} only in this agent’s own workspace. Bring ${n > 1 ? 'them' : 'it'} into your project at the review desk.`, true)); }
  const home = x => { if (!w) return x; const r = path.relative(w.path, x); return r.startsWith('..') || path.isAbsolute(r) ? x : path.join(w.top, r); }, seen = review.touched(s.id), gone = new Set(seen.undone.map(home)), files = [...new Set([...seen.files, ...[...s.files.keys()].map(x => path.resolve(s.cwd || f.path, x))].map(home))].filter(x => !gone.has(x) || seen.files.some(y => home(y) === x));
  if (!files.length && gone.size) return put(P('none', 'Undone', 'You undid its changes.')); if (w?.status === 'closed' && !w.brought) return put(P('none', 'Thrown away', 'You threw its workspace away, so none of its changes are in your project.'));
  return put(await ship.place(f.path, { cwd: w ? w.top : s.cwd, files, since: Math.min(s.started || Date.now(), seen.at || Infinity) - 5000, branch: w ? '' : s.branch }));
}
async function lookAt(f, fetch) {
  shipped.set(f.key, Date.now()); let s = await ship.look(f.path, { fetch }); if (fetch && managed(f) && ![...sessions.values()].some(a => a.floor === f && !workspace.of(a.id) && ['working', 'thinking', 'waiting'].includes(a.status(Date.now()))) && await upcoming.sync(f.key, f.path).catch(() => false)) s = await ship.look(f.path, {}); spaces.set(f.key, (await workspace.list(f.key)).filter(w => w.files && !w.busy).map(w => ({ agent: w.agent, title: w.title, files: w.files, at: w.at })));
  for (const a of [...sessions.values()]) if (a.floor === f && !a.sub && a instanceof Session && ['done', 'asleep'].includes(a.status(Date.now())) && !a.gone(Date.now())) await whereIs(a, f); shipped.set(f.key, Date.now()); soon(); return s;
}
const codeOf = f => { if (flag('demo')) return require('./demo').code(f.name); const s = f.path && ship.last(f.path); if (!s) return null; const l = spaces.get(f.key) || []; return { ...ship.view(s), spaces: l, ask: (s.ask || 0) + l.length }; };
function shipTick(now) { // one project at a time: soon after something happened there, otherwise every 5 minutes
  if (looking || flag('demo')) return; const f = [...floors.values()].filter(f => f.path && !isRemoved(f) && fs.existsSync(f.path)).map(f => [f, shipped.get(f.key) || 0]).filter(([f, at]) => now - at > 5 * MIN || (f.last > at - 3000 && now - at > 15e3)).sort((a, b) => a[1] - b[1])[0]?.[0]; if (!f) return;
  looking = true; const old = ship.last(f.path); lookAt(f, !old || now - old.fetched > 15 * MIN).catch(e => console.error(`${f.name}: ${e.message}`)).finally(() => { looking = false; });
}
async function tellWhere(id, floor) { // an agent stopped: say at once if its work still needs you
  const f = [...floors.values()].find(f => f.key === floor), s = byId(id); if (!f?.path || !s) return; await lookAt(f, true); const p = await whereIs(s, f); soon(); if (p?.ask) notice(`${f.name}: “${cut(oneLine(plain(s.title || s.firstPrompt || 'An agent'), 100), 70)}” has stopped, but it is not in production. ${p.text}`);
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
// Where an agent works: the git worktree it already has, a new one if its floor gives each job its own, or the project folder.
// A conversation can only go on in the folder it started in, so an agent never moves between the two.
async function placeOf(f, id, title, resume) {
  const w = workspace.of(id); if (w) { if (managed(f)) await upcoming.refresh(f.key, f.path, w).catch(e => console.error('Newer work wasn’t added: ' + e.message)); return w; }
  if (workspace.closed(id)) throw new Error('This agent’s own workspace was thrown away, so it can’t go on. Start a new agent.');
  if (resume || !workspace.on(f.key) && !managed(f)) return null;
  try { return await workspace.create(f.key, id, title, f.path, managed(f) ? await upcoming.start(f.key, f.path) : ''); } catch (e) { notice(`This agent works in the project folder itself, not in its own workspace: ${e.message}`); return null; }
}
// Every job started here goes through this: picture of the files, run, picture again for the review desk.
async function launch(o) { // a goal hears about everything that happens in its conversation, also when it can't start
  let mine = ''; try { return await start({ ...o, begun: id => { o.begun?.(id); if (!o.repair && goals.has(id)) { mine = id; goals.began(id); } } }); } catch (e) { if (mine) goals.ended(mine, { ok: false, why: e.message }); throw e; }
}
async function start({ floor, text, mode = 'auto', model, effort, files, title, done, id, cwd, tree, under, repair, begun }) { // tree, under, repair, begun: a repair of the next version (next.js)
  const f = real(floor), resume = !!id, words = text; id ||= crypto.randomUUID(); runner.check({ mode, model, effort }); let dirs; ({ text, dirs } = desk.attach(text, files)); if (!runner.ready()) throw new Error('Claude Code isn’t installed as a command on this computer, so I can’t start agents from here.'); if (runner.active(id) || preparing.has(id)) throw new Error('This agent is still busy.');
  const name = cut(oneLine(title || words || 'Look at my files', 200), 160);
  preparing.set(id, floor); let w = null; begun?.(id); try { w = await placeOf(f, id, name, resume); if (w) cwd = w.path; if (repair && !w) throw new Error('A repair needs its own copy of the project.'); if (tree) await upcoming.lay(w, tree, under); await review.begin(floor, id, name, cwd || f.path, w?.branch); } finally { preparing.delete(id); }
  try {
    if (access.why(id, floor)) { if (mode === 'auto') mode = 'default'; if (mode !== 'plan') text += '\n\n' + NO_QUESTIONS; } // auto: Claude's own checks would still block steps you allowed
    const since = Date.now(); if (!resume && !upcoming.apps(floor)) text += '\n\nThe owner’s connected apps (Notion, Gmail and so on) are off here. If this work can’t be done without one, do the rest and say which one you need.';
    text += together(f, id, !w);
    const kept = desk.remember(id, { dirs, mode, model: model || '', effort: effort || '' });
    runner.run({ id, cwd: cwd || f.path, text: String(text), mode, model, effort, dirs: kept.dirs, resume, apps: upcoming.apps(floor), done: r => {
      finishing.set(id, floor); if (sandbox.of(floor).on) sandbox.clean(id); if (!done && !r.ok && !r.stopped && !r.limited) notice('An agent stopped with a problem: ' + (r.why || 'no details given')); if (r.ok) team.earn(floor, 10, 'turns');
      review.end(id).then(async v => { if (!w) warnings(f, v, r.text); const doc = !repair && await paper(f, id, r, since); return collect(f, id, { ok: r.ok, title: name, said: r.text, doc }); }).catch(e => notice(`${f.name}: I couldn’t add an agent’s work to the finished changes: ${e.message}`)).finally(() => { finishing.delete(id); if (!repair && goals.has(id)) { const s = byId(id), h = helpersOf(s); goals.ended(id, r, { piece: !!upcoming.of(id)?.piece || !managed(f) && review.forAgent(id)?.status === 'open', helpers: h, tokens: s ? s.tokens + h.reduce((n, x) => n + x.tokens, 0) : 0 }); } done?.(r); if (managed(f)) { if (r.ok && !upcoming.of(id)?.piece) team.ready(id, true); upcoming.advance(f.key, f.path); } if (!r.limited && (r.ok || r.stopped)) next(id); if (r.ok && !managed(f)) tellWhere(id, floor).catch(() => { }); soon(); });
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
Rules: work in small steps that are each finished and tested. ${workspace.of(b.id) ? 'You work in your own copy of the project: don’t switch branches.' : `If this is a git repository, first create and use a branch named boost/${new Date().toISOString().slice(0, 10)} and never change the main branch.`} Don't push, publish, deploy, send anything or delete files you didn't create. End each turn with one sentence about what you did. If nothing useful is left, end your message with BOOST-DONE.`;
function round(b) {
  b.round++; b.state = 'running'; b.back = 0;
  const extra = (queues.get(b.id) || []).map(m => desk.attach(m.text, m.files)); queues.delete(b.id); const kept = desk.remember(b.id, { dirs: [...(b.dirs || []), ...extra.flatMap(x => x.dirs)], mode: b.mode, model: b.model || '', effort: b.effort || '' });
  const mode = b.mode === 'auto' && access.why(b.id, b.floor) ? 'default' : b.mode;
  runner.run({ id: b.id, cwd: b.cwd, text: boostText(b) + extra.map(x => '\n\nA message from me: ' + x.text).join(''), mode, model: b.model, effort: b.effort, dirs: kept.dirs, resume: b.round > 1, apps: upcoming.apps(b.floor), done: async r => {
    if (sandbox.of(b.floor).on) sandbox.clean(b.id); if (r.ok) team.earn(b.floor, 15, 'rounds'); b.said = cut(r.text, 1500); await review.end(b.id, b.state === 'running' && r.ok); if (b.state !== 'running') return boosted(b); b.bad = r.ok ? 0 : b.bad + 1;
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
function endBoost(b, why) { b.state = 'ended'; b.why = why; if (runner.active(b.id)) runner.stop(b.id); else review.end(b.id).then(() => boosted(b)); const f = [...floors.values()].find(f => f.key === b.floor); notice(`Boost on ${f?.name || 'a project'} ended. ${why}`); if (f && !managed(f)) setTimeout(() => tellWhere(b.id, b.floor).catch(() => { }), 3000).unref(); }
function boosted(b) { const f = [...floors.values()].find(f => f.key === b.floor); if (managed(f)) return collect(f, b.id, { ok: true, title: b.goal, said: b.said }).then(() => upcoming.advance(f.key, f.path)).catch(e => notice(`${f.name}: ${e.message}`)); }
function wakeBoosts(now) { for (const b of boosts.values()) if (b.state === 'paused' && now >= b.back) try { round(b); } catch (e) { endBoost(b, e.message); } }
// Durable state. Boosts and waiting messages live in memory here, so they are also written to disk whenever they change,
// and a crash or restart doesn't lose them. Open reviews (review.js), the board and the night shift (team.js) keep their own files.
let liveSaved = '';
function persist() {
  const v = { boosts: [...boosts.values()].filter(b => b.state !== 'ended'), queues: [...queues] }, j = JSON.stringify(v); if (j === liveSaved) return;
  liveSaved = j; Object.assign(store.get('live', {}), v); store.save('live');
}
// After a restart: messages that were waiting are back in their queue (send them from the agent's page), and boosts that
// were running continue their conversation a minute later, where they stopped. Their review starts again from the files as they are now.
async function restore(l) { // l: the saved state, read before anything could write over it
  const night = team.night();
  for (const [id, q] of Array.isArray(l.queues) ? l.queues : []) if (typeof id === 'string' && Array.isArray(q) && q.length) queues.set(id, q.slice(0, 10));
  for (const b of Array.isArray(l.boosts) ? l.boosts : []) {
    if (!b?.id || !b.floor || boosts.has(b.floor)) continue;
    if (b.until === 'night' && !night.active) continue; // its night is over
    if (!fs.existsSync(b.cwd || '')) { notice('A boost couldn’t continue after the restart: its folder is gone.'); continue; }
    Object.assign(b, { state: 'paused', back: Date.now() + 60e3, why: '' }); boosts.set(b.floor, b);
    await review.begin(b.floor, b.id, 'Boost: ' + oneLine(b.goal, 120), b.cwd, workspace.of(b.id)?.branch || '');
    notice(`A boost was interrupted when the factory closed. It continues in a minute: ${oneLine(b.goal, 80)}`);
  }
}

const opened = new Map(); // agents from the last days that you look up again
function byId(id) {
  const s = [...sessions.values()].find(s => s.id === id); if (s) { opened.delete(id); return s; } if (!/^[\w-]+$/.test(id || '')) return null;
  for (const [file, sub] of transcripts()) if (!sub && path.basename(file, '.jsonl') === id) { let o = opened.get(id); if (!o) { if (opened.size > 20) opened.clear(); opened.set(id, o = new Session(file, null)); } try { o.poll(fs.statSync(file).size); } catch { return null; } if (!o.cwd) return null; o.floor = floorFor(o.cwd, o.last); return o; } return null;
}
const known = k => { if (![...floors.values()].some(f => f.key === k)) throw new Error('I don’t know this project.'); return k; };
const ACTIONS = {
  hello: () => ({}),
  life_settings: ({ settings }) => life.configure(settings),
  async life_check() { await life.provider.check(); return life.view(); },
  async life_generate({ agent = 'gossip', floor, scenario }) { if (floor) known(floor); return await life.generate(agent, { manual: true, floor, scenario }) || {}; },
  life_reset: () => life.reset(),
  task_add: ({ floor, text, mode, model, effort, files, prio, kind, after, goal, done }) => { runner.check({ mode, model, effort }); desk.attach('', files); return team.add(known(floor), text, { mode, model, effort, files, prio, kind, after, goal, done }); },
  task_many: ({ floor, mode, goal, tasks }) => (runner.check({ mode }), team.addMany(known(floor), { mode, goal, tasks, from: 'planned by the manager' })),
  async plan({ floor, goal }) { // the manager splits a goal into tasks; nothing goes on the board until you say so
    if (flag('demo')) { if (!String(goal || '').trim()) throw new Error('Write the goal first.'); await new Promise(r => setTimeout(r, 600)); return manager.parsePlan(JSON.stringify(DEMO_PLAN), goal); }
    const f = real(floor); const t = manager.plan(f.key, f.path, goal, health.limit, [...team.board(f.key).tasks.map(t => '- ' + oneLine(t.text, 160)), ...upcoming.view(f.key).pieces.map(p => '- ' + p.title)].join('\n')); soon(); try { return await t; } finally { soon(); }
  },
  task_edit: ({ id, text, prio, kind, after, goal, done }) => (team.edit(id, { text, prio, kind, after, goal, done }), {}), task_back: ({ id, text }) => (team.back(id, text), {}), task_remove: ({ id }) => (team.remove(id), {}), task_first: ({ id }) => (team.first(id), {}), task_again: ({ id }) => (team.again(id), {}), task_done: ({ id }) => (team.done(id), {}),
  async task_start({ id }) { await team.start(id); return {}; }, board_auto: ({ floor, on }) => (real(floor), team.auto(floor, on === true), {}),
  night({ on, ...p }) { if (on) { (p.floors || []).forEach(real); team.plan(p); } else team.cancel(); return {}; },
  async review({ id, what, message }) { const r = await review.act(id, what, message); if (what !== 'redo') { team.count('reviews'); team.did('review'); } return r; },
  isolate: ({ floor, on }) => (real(floor), workspace.set(floor, on === true), {}),
  async space({ agent, what }) { // an agent's own workspace: bring its changes into your folder, or throw it away
    if (flag('demo')) throw new Error('This is the demo.'); if (what === 'bring') { const r = await workspace.bring(agent); team.count('reviews'); team.did('review'); return r; }
    if (what === 'close') { if (runner.active(agent) || preparing.has(agent) || finishing.has(agent)) throw new Error('The agent is still working in this workspace. Stop it first.'); return workspace.close(agent); } throw new Error('Unknown action.');
  },
  theme: ({ floor, theme }) => (team.setTheme(floor === '#ceo' ? floor : known(floor), theme), {}), party: () => (team.count('party'), {}),
  async brief({ floor }) { const f = real(floor); const t = manager.write(f.key, f.path, health.limit); soon(); return { brief: await t }; },
  async talk({ floor, text, files }) { // a question for the floor's manager; the answer lands in the conversation
    const f = flag('demo') ? [...floors.values()].find(f => f.key === known(floor)) : real(floor), now = () => { nudge++; soon(); };
    if (flag('demo')) { talk.demo(f.key, text, floorFacts(f)); now(); return {}; }
    await talk.ask(f.key, f.path, { text, files: desk.forTalk(files) }, async () => { await Promise.all([lookAt(f, true), manager.facts(f.path)]); return floorFacts(f); }, health.limit, now, async (goal, words, on, ids = []) => { if (!managed(f)) throw new Error('On this floor you handle git yourself.'); if (!runner.ready()) throw new Error('Claude Code isn’t installed as a command on this computer.'); const g = on && goals.view(f.key).find(g => g.id === on); if (g?.state === 'doing') await ACTIONS.message({ id: g.agent, text: words, mode: 'auto', files: ids }); else if (g) goals.more(on, goal, words, ids); else goals.give(f.key, goal, ids, words); goals.tick(Date.now()); }); return {};
  },
  async next({ floor, what, id, tree, anyway, cmd, url, apps }) { // your clicks on the next version
    const f = real(floor), go = () => { upcoming.advance(f.key, f.path, true); return {}; }; if (what === 'deploy') { const r = await upcoming.deploy(f.key, f.path, { tree, anyway }); await lookAt(f, false); return r; }
    if (what === 'undo') { const r = await upcoming.undo(f.key, f.path, id); await lookAt(f, false); return r; } if (what === 'include') { await upcoming.include(f.key, f.path, id); return go(); } if (what === 'leave') { await ship.act(f.path, 'ignore', { id }); await lookAt(f, false); return {}; }
    if (what === 'out' || what === 'back') { upcoming.out(f.key, id, what === 'back'); return go(); } if (what === 'drop') { upcoming.drop(f.key, id); return {}; } if (what === 'software') { results.software(upcoming.software(f.key, id)); return go(); } if (what === 'settings') { upcoming.settings(f.key, { cmd, url, apps }); return cmd === undefined && url === undefined ? {} : go(); } if (what === 'check') return go(); if (what === 'on' || what === 'off') { upcoming.set(f.key, what === 'on'); return what === 'on' ? go() : {}; } throw new Error('Unknown action.');
  },
  async task_now({ floor, text, prio, kind, done, goal, files }) { desk.attach('', files); const f = real(floor), t = team.add(f.key, text, { mode: 'auto', prio, kind, done, goal, files }); await team.start(t.id); return t; }, // the manager proposed it and you said yes: it starts at once
  async goal({ floor, text, files }) { const f = real(floor); if (!managed(f)) throw new Error('On this floor you handle git yourself. Let the manager do it first, under Technical details.'); if (!runner.ready()) throw new Error('Claude Code isn’t installed as a command on this computer, so I can’t start.'); desk.attach('', files); const g = goals.give(f.key, text, files); goals.tick(Date.now()); return { id: g.id }; }, // you give the manager a goal and it carries it out
  goal_do({ id, what }) { if (flag('demo')) throw new Error('This is the demo.'); if (what === 'go') goals.go(id); else if (what === 'hold') goals.hold(id); else if (what === 'remove') goals.remove(id); else throw new Error('Unknown action.'); return {}; },
  talk_clear: ({ floor }) => (talk.clear(known(floor)), nudge++, {}),
  async boost({ floor, text, mode, until, resume, model, effort, files }) {
    const f = real(floor); if (!String(text || '').trim()) throw new Error('Write a goal for the boost.');
    if (['running', 'paused'].includes(boosts.get(f.key)?.state)) throw new Error('This floor is already boosted.');
    if (!['limit', 'hour', 'rounds', 'night'].includes(until)) throw new Error('Choose when the boost should stop.');
    runner.check({ mode, model, effort }); const got = desk.attach(cut(String(text).trim(), 4000), files);
    const b = { model, effort, dirs: got.dirs, floor: f.key, cwd: f.path, id: crypto.randomUUID(), goal: got.text, mode, until, resume: !!resume, round: 0, bad: 0, at: Date.now(), state: 'running', why: '', back: 0 };
    boosts.set(f.key, b); try { const name = 'Boost: ' + oneLine(b.goal, 120), w = await placeOf(f, b.id, name, false); if (w) b.cwd = w.path; await review.begin(f.key, b.id, name, b.cwd, w?.branch); if (b.state === 'running') round(b); } catch (e) { boosts.delete(f.key); throw e; } return { id: b.id };
  },
  async ship({ floor, what, id, message }) { // commit, push or merge: only ever from your click
    const f = real(floor); if (what !== 'ignore' && (busyFloor(f.key) || [...sessions.values()].some(s => s.floor === f && s instanceof Session && !workspace.of(s.id) && ['working', 'thinking', 'waiting'].includes(s.status(Date.now()))))) throw new Error('An agent is still working on this project. Wait until it has finished, or stop it first.');
    const r = await ship.act(f.path, what, { id, message }); await lookAt(f, false); return r;
  },
  async ship_check({ floor }) { if (flag('demo')) return {}; for (const f of floor ? [real(floor)] : [...floors.values()].filter(f => f.path && !isRemoved(f) && fs.existsSync(f.path))) await lookAt(f, 'now'); return {}; },
  unboost({ floor }) { const b = boosts.get(floor); if (b) endBoost(b, 'You stopped it.'); return {}; },
  async broadcast({ list, text, mode, model, effort, files }) {
    if (!Array.isArray(list) || !list.length || list.length > 8) throw new Error('Choose between 1 and 8 projects.'); if (!String(text || '').trim()) throw new Error('Write what the agents should do.');
    list.forEach(real); return { ids: await Promise.all(list.map(floor => launch({ floor, text, mode, model, effort, files }))) };
  },
  stopall({ floor }) {
    goals.holdAll(floor);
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
    removed()[floor] = { name: f.name, path: f.path, at: Date.now() }; store.save('removed'); goals.holdAll(floor); team.leave(floor); access.set('floor', floor, false);
    const given = access.view().agents; for (const s of sessions.values()) if (s.floor === f && given[s.id]) access.set('agent', s.id, false); return { name: f.name };
  },
  restore_floor({ floor }) {
    const r = Object.hasOwn(removed(), floor) && removed()[floor]; if (!r) throw new Error('This floor is already back.');
    if (![...floors.values()].some(f => f.key === floor)) { // unused for so long that nothing else keeps it open
      if (!r.path) throw new Error('This floor only came from a Claude chat. It can come back when a chat checks in for it again.'); if (!fs.existsSync(r.path)) throw new Error('Its folder is no longer at ' + r.path); floorFor(desk.folder(r.path), Date.now());
    } bringBack(floor); return { floor };
  },
  fire({ id }) { // the conversation goes to the drawer; nothing in the project changes
    if (flag('demo')) throw new Error('Demo agents have a permanent contract.'); if (goals.has(id)) throw new Error('This is the manager’s own work. Forget the goal instead.'); const s = byId(id); if (!s || s.sub) throw new Error('This agent already left.'); if (runner.active(id) || preparing.has(id) || finishing.has(id) || !['done', 'asleep'].includes(s.status(Date.now())) && !(s instanceof Chat)) throw new Error('This agent is still working. Stop it first.');
    if ([...boosts.values()].some(b => b.id === id && ['running', 'paused'].includes(b.state))) throw new Error('This agent is boosted. Stop the boost first.');
    const c = staff.fire({ id: s.id, file: s.file, chat: s instanceof Chat }, { title: s.view(Date.now()).title, floor: s.floor?.key, name: s.floor?.name }); sessions.delete(s.file); opened.delete(id); queues.delete(id); team.count('fired'); return { id: c.id, title: c.title };
  },
  fire_done({ floor }) { const l = [...sessions.values()].filter(s => s.floor?.key === floor && !s.sub && !s.gone(Date.now()) && ['done', 'asleep'].includes(s.status(Date.now()))); let n = 0; for (const s of l) try { ACTIONS.fire({ id: s.id }); n++; } catch { } if (!n && l.length) throw new Error('I couldn’t let anyone go. Try them one by one.'); return { fired: n }; },
  rehire({ id }) { const c = staff.rehire(id); bringBack(c.floor); return { agent: c.agent, floor: c.floor }; }, forget({ id }) { staff.forget(id); return {}; },
  access({ scope, key, on, how }) {
    if (flag('demo')) throw new Error('The red button only works in the real factory. Open it with start.'); if (scope === 'floor') known(key); if (scope === 'agent') { const s = byId(key); if (!s || s instanceof Chat) throw new Error('This agent can’t get access from here.'); }
    access.set(scope, key, on === true, how); if (on === true) for (const r of [...requests.values()]) permit(r); return {};
  },
  rule: ({ id, do: d, hard }) => (policy.set(id, { do: d, hard }), {}), rules_reset: () => (policy.reset(), {}),
  async sandbox({ floor, on, image, network }) { if (flag('demo')) throw new Error('This is the demo. Open the factory with start to use the sandbox.'); return sandbox.set(known(floor), { on, image, network }); },
  buy: ({ item, floor }) => (team.buy(item, known(floor)), {}), mission: ({ what, extra }) => (team.did(what, extra), {}), claim() { return { got: team.claim() };
  },
  open_file({ agent, n, how }) { if (flag('demo')) throw new Error('This is the demo.'); results.open(String(agent || ''), Number(n) || 0, how === 'folder' ? 'folder' : 'open', notice); return {}; },
  stop({ id }) { runner.stop(id); return {}; },
};
function readBody(req, max, cb) { let b = [], n = 0; req.on('data', d => { n += d.length; if (n > max) req.destroy(); else b.push(d); }).on('end', () => { let j; try { j = JSON.parse(Buffer.concat(b).toString('utf8')); } catch { } cb(j && typeof j === 'object' ? j : null); }); }
function post(req, res, p) {
  const say = (code, o) => res.writeHead(code, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify(o));
  // Other websites can't set these headers without the permission this server never gives.
  if (p === '/hook' && req.headers['x-factory-hook'] === '1' && !req.headers.origin) return readBody(req, 20e6, e => e ? hold(e, res) : say(400, {}));
  if (p === '/guard' && req.headers['x-factory-hook'] === '1' && !req.headers.origin) return readBody(req, 20e6, e => { try { e ? guard(e, res) : say(400, {}); } catch (x) { say(500, { error: x.message }); } });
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
const DEMO_PLAN = { goal: 'Customer reviews', tasks: [{ text: 'Add a reviews table (product, rating 1 to 5, text, date) and a migration in db/migrations.', kind: 'feature', prio: 'high', done: ['The migration runs on an empty database', 'Old products still load'], after: -1 }, { text: 'Add GET and POST /api/products/:id/reviews in src/api/products.js, with validation.', kind: 'feature', prio: 'normal', done: ['A rating outside 1 to 5 is refused', 'Tests cover both routes'], after: 0 }, { text: 'Show the average rating and the newest reviews on the product page, with a small form to add one.', kind: 'feature', prio: 'normal', done: ['The page works with zero reviews', 'The form shows errors next to the fields'], after: 1 }, { text: 'Check the reviews for spam words and very long text before saving them.', kind: 'chore', prio: 'low', done: '- Long text is cut at 2000 characters', after: 1 }] };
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
    if (words || title) return { id: path.basename(r.file, '.jsonl'), at: s?.last || r.at, title: oneLine(String(title || '').replace(/<[^>]*(>|$)/g, ' '), 140) || 'Latest session', said: oneLine(plain(words), 600) };
  } return null;
}
const tried = new Map(); // floor key -> when its page last asked GitHub
const placed = new Map(); // agent id -> the look its place comes from
function freshen(ids, f) { // agents that went home: their work can still wait for you, so look again when something changed
  const at = ship.last(f.path)?.at; if (!at || flag('demo')) return; const l = [...new Set(ids)].filter(id => id && placed.get(id) !== at).slice(0, 12); if (!l.length) return; for (const id of l) placed.set(id, at);
  (async () => { let changed = false; for (const id of l) { const s = byId(id); if (!(s instanceof Session) || s.sub) continue; const was = JSON.stringify(places.get(id)); await whereIs(s, f); changed ||= was !== JSON.stringify(places.get(id)); } if (changed) { nudge++; soon(); } })().catch(() => { });
}
let nudge = 0; // changes the snapshot, so open pages ask again
function recentOf(f, now) { // the floor's sessions of the last days, newest first
  const recent = [];
  for (const [file, sub] of transcripts()) if (!sub) try { const st = fs.statSync(file); if (now - st.mtimeMs < FLOOR_DAYS * 864e5) { const cwd = sessions.get(file)?.cwd || readCwd(file); if (cwd && !noFloor(cwd) && floorFor(cwd, 0) === f) recent.push({ at: st.mtimeMs, file, size: st.size }); } } catch { }
  return recent.sort((a, b) => b.at - a.at);
}
// Everything the manager knows when you talk to it (talk.js): who is here, who was here lately, tasks, reviews and git.
function withoutPapers(f, c) { // finished documents in your folder are yours to keep: nobody asks whether they should go out
  const top = !flag('demo') && ship.last(f.path)?.top; if (!c?.dirty?.length || !top) return c; const mine = results.paths(); return { ...c, dirty: c.dirty.map(d => { if (d.folder || d.n > d.files.length) return d; const files = d.files.filter(x => !mine.has(results.low(path.join(top, x)))); return { ...d, files, n: files.length }; }).filter(d => d.n) };
}
async function oldPapers() { // documents finished before the factory knew about them: show the file instead of a deployment
  for (const f of floors.values()) if (f.path && managed(f)) for (const g of goals.view(f.key)) {
    const w = g.agent && workspace.of(g.agent); if (!w || results.of(g.agent) || !['ready', 'answered'].includes(g.state) || !fs.existsSync(w.path)) continue; const p = upcoming.of(g.agent)?.piece;
    try { results.take(g.agent, { text: g.said, from: w.path, top: w.top, since: w.at + 4000, changed: p ? (await review.changed(w.top, p.base, p.tree)).map(x => x.f) : [], old: true }); } catch (e) { console.error('An older document: ' + e.message); }
  } upcoming.papers(results.isDoc); soon();
}
function floorFacts(f, recent = recentOf(f, Date.now()), now = Date.now()) {
  const here = [...sessions.values()].filter(s => s.floor === f && s.events.length && !s.gone(now) && !s.sub), ids = new Set(here.map(s => s.id)), b = team.board(f.key), t = health.state.limit;
  const agents = here.map(s => { const v = s.view(now); return { id: s.id, chat: s instanceof Chat, status: v.status, title: oneLine(plain(v.title), 200), doing: v.doing, now: s.tasks.find(t => t.status === 'in_progress')?.text || '', me: goals.has(s.id), tasks: v.tasks, files: [...s.files.keys()].slice(-6), last: s.last || now, place: v.place, said: oneLine(plain(s.events.findLast(e => e.kind === 'say')?.text || ''), 600) }; }).sort((a, b) => b.last - a.last).slice(0, 25);
  for (const r of recent.slice(0, 14)) { const id = path.basename(r.file, '.jsonl'); if (ids.has(id) || agents.length > 30) continue; const title = sessions.get(r.file)?.title || titleOf(r.file, r.size); if (title) agents.push({ id, me: goals.has(id), status: 'gone', title: oneLine(title, 200), last: r.at, place: places.get(id), said: oneLine(plain(lastWords(r.file, r.size)), 600) }); }
  return { goals: goals.view(f.key).map(g => ({ ...g, results: results.view(g.agent) })), next: flag('demo') ? demoNext(f.name) : managed(f) && codeOf(f)?.git ? { ...upcoming.view(f.key), had: [...upcoming.included(f.key)] } : null, name: f.name, about: manager.brief(f.key)?.about || manager.about(f.path), agents, code: withoutPapers(f, codeOf(f)), tasks: b.tasks.map(t => ({ ...t, place: places.get(t.agent) })), reviews: review.of(f.key).filter(r => r.status === 'open'), boost: boostView(boosts.get(f.key)), limit: t?.until || 0 };
}
const demoNext = name => require('./demo').next(name);
async function floorDetail(key) {
  const f = [...floors.values()].find(f => f.key === key); if (!f) return null; const now = Date.now(), recent = recentOf(f, now);
  if (!flag('demo') && f.path && fs.existsSync(f.path)) { const c = ship.last(f.path); if (!c) await lookAt(f, false); if ((!c || now - c.fetched > 5 * MIN) && now - (tried.get(key) || 0) > MIN) { tried.set(key, now); lookAt(f, true).catch(() => { }); } }
  if (f.path) freshen([...recent.slice(0, 8).map(r => path.basename(r.file, '.jsonl')), ...team.board(key).tasks.filter(t => ['check', 'done', 'failed'].includes(t.status)).map(t => t.agent)], f);
  const work = [...sessions.values()].filter(s => s.floor === f && s.events.length && !s.gone(now) && !s.sub).map(s => ({ ...s.view(now), files: [...s.files.keys()].slice(-5), now: s.tasks.find(t => t.status === 'in_progress')?.text || '' }));
  return { key, name: f.name, path: f.path, last: f.last, facts: flag('demo') ? { about: 'A small online shop used for this demo: customers browse products, fill a cart and follow their orders.', stack: ['Node.js', 'Docker'], branch: 'main', commits: [{ at: now - 42 * MIN, text: 'Fix the cart total on mobile' }], dirty: 3, github: '' } : f.path && fs.existsSync(f.path) ? await manager.facts(f.path) : null, brief: manager.brief(key), briefing: manager.busy.has(key), code: (c => c && { ...c, at: undefined })(codeOf(f)), boost: boostView(boosts.get(key)), board: (b => ({ ...b, tasks: b.tasks.map(t => ({ ...t, place: places.get(t.agent) })) }))(team.board(key)), reviews: review.of(key), goals: goalsOf(f), level: team.level(key), theme: team.theme(key), access: access.floor(key), next: flag('demo') ? demoNext(f.name) : f.path ? upcoming.view(f.key) : null, talk: { now: talk.now(floorFacts(f, recent, now)), log: talk.log(key), busy: talk.busy(key) }, recent: recent.slice(0, 15).map(r => ({ id: path.basename(r.file, '.jsonl'), at: r.at, title: sessions.get(r.file)?.title || titleOf(r.file, r.size) })).filter(r => r.title), done: (l => l && { ...l, place: places.get(l.id) || undefined })(lastFinished(recent, now)), work };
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
      if (s.cwd && !noFloor(s.cwd)) s.floor = floorFor(s.cwd, s.last);
      if (age > 2 * LEAVES && s.gone(now)) sessions.delete(file);
    } else if (!sub) { const cwd = readCwd(file); if (cwd && !noFloor(cwd)) floorFor(cwd, st.mtimeMs); }
  }
  for (const f of desk.folders()) if (fs.existsSync(f.path)) floorFor(f.path, f.at);
  scanHome(now); shipTick(now); if (!flag('demo')) for (const f of floors.values()) if (managed(f) && upcoming.has(f.key) && !isRemoved(f)) upcoming.tick(f.key, f.path, now); wakeBoosts(now); if (!flag('demo')) { team.tick(now); goals.tick(now); persist(); } team.crowd([...sessions.values()].filter(s => s.floor && !s.sub && ['working', 'thinking'].includes(s.status(now))).length);
  for (const file of sessions.keys()) if (!fs.existsSync(file)) sessions.delete(file);
  for (const r of requests.values()) { // answered in Claude Code itself: the step has moved on
    const s = [...sessions.values()].find(s => s.request?.() === r); if (!s) continue;
    if ([...s.pending.values()].some(p => p.tool === r.tool && p.ts <= r.at + 3000)) r.seen = true;
    else if (r.seen || s.last > r.at + 1500) { requests.delete(r.id); for (const w of r.waiting) w.end('{}'); }
  }
  const live = [...sessions.values()].filter(s => s.floor && s.events.length && !s.gone(now));
  const out = {
    nudge, version: VERSION, demo: flag('demo'), canRun: runner.ready(), health: flag('demo') ? DEMO_HEALTH(now) : health.view(now), format: transcript.drift(), today: tokensToday(now), night: team.night(), trophies: team.cabinet().filter(t => t.at).map(t => t.id), ceoTheme: team.theme('#ceo'), access: access.all(), coins: team.coins(), missions: team.missions(), notices, found: projectRoots.some(r => fs.existsSync(r)), watching: projectRoots,
    removed: Object.entries(removed()).map(([key, r]) => ({ key, name: r.name, path: r.path, at: r.at })).sort((a, b) => b.at - a.at),
    projects: [...floors.values()].filter(f => !isRemoved(f)).sort((a, b) => b.last - a.last).map(f => ({
      key: f.key, name: f.name, path: f.path, last: f.last, board: team.counts(f.key), level: team.level(f.key), theme: team.theme(f.key), things: team.things(f.key), access: access.floor(f.key), reviews: review.waiting(f.key), ship: (c => c ? managed(f) ? (v => ({ ask: ['ready', 'untested'].includes(v.state) ? 1 : 0, at: c.at, next: v.state, n: v.n, tree: v.tree }))(upcoming.view(f.key)) : { ask: c.ask, at: c.at } : undefined)(codeOf(f)), briefing: manager.busy.has(f.key), boost: flag('demo') ? DEMO_BOOST(f, live) : boostView(boosts.get(f.key)),
      boss: bossOf(f, now, flag('demo') ? demoNext(f.name) : managed(f) && upcoming.has(f.key) ? upcoming.view(f.key) : null),
      agents: live.filter(s => s.floor === f).sort((a, b) => a.started - b.started).map(s => s.view(now)),
    })),
  };
  // An allowlisted projection only: no task text, transcripts, code, paths, tool input or credentials.
  const byAgent = new Map(live.map(s => [s.id, s]));
  life.observe(out.projects.map(p => ({ key: p.key, name: p.name, ship: p.ship,
    agents: p.agents.map(a => { const fail = byAgent.get(a.id)?.events.findLast(e => e.kind === 'tool' && e.state === 'fail'); return { id: a.id, sub: a.sub, boss: a.boss, role: a.role, status: a.status, needsReview: !!a.place?.ask, since: a.since, tokens: a.tokens, tools: a.tools, model: a.model, failureSeq: fail?.n, failureAt: fail?.ts }; }),
    lifeTasks: team.board(p.key).tasks.map(t => ({ id: t.id, n: t.n, status: t.status, agent: t.agent, at: t.log?.at(-1)?.at || t.at })),
  })));
  life.tick(); out.life = life.summary();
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
  if (u.pathname === '/spaces') return json(async () => ({ on: workspace.on(u.searchParams.get('floor')), list: flag('demo') ? [] : await workspace.list(u.searchParams.get('floor')) }));
  if (u.pathname === '/space') return json(() => workspace.show(u.searchParams.get('agent')));
  if (u.pathname === '/nights') return json(() => team.nights());
  if (u.pathname === '/trophies') return json(() => team.cabinet());
  if (u.pathname === '/former') return json(() => staff.former());
  if (u.pathname === '/access') return json(() => ({ ...access.view(), log: access.log() }));
  if (u.pathname === '/policy') return json(() => ({ rules: policy.rules(), log: policy.log(), sandbox: u.searchParams.get('floor') ? sandbox.of(u.searchParams.get('floor')) : null }));
  if (u.pathname === '/shop') return json(() => team.shop());
  if (u.pathname === '/life') return json(() => life.view());
  if (u.pathname === '/life/employee') return json(() => life.employee(u.searchParams.get('id')));
  const cwdOf = () => { const f = [...floors.values()].find(f => f.key === u.searchParams.get('floor')); if (!f?.path) throw new Error('No folder'); return f.path; };
  if (u.pathname === '/files') return json(() => desk.find(cwdOf(), u.searchParams.get('q')));
  if (u.pathname === '/commands') return json(() => desk.commands(cwdOf()));
  if (u.pathname === '/picture') { const f = desk.picture(u.searchParams.get('id')); if (!f) { res.writeHead(404).end(); return; } return void fs.readFile(f, (e, b) => e ? res.writeHead(404).end() : res.writeHead(200, { 'Content-Type': 'image/' + ({ jpg: 'jpeg' }[path.extname(f).slice(1).toLowerCase()] || path.extname(f).slice(1).toLowerCase()) }).end(b)); } // a picture you attached in the conversation
  if (u.pathname === '/floor') {
    floorDetail(u.searchParams.get('key')).then(d => res.writeHead(d ? 200 : 404, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify(d || {}))).catch(e => res.writeHead(500).end('{}')); return;
  }
  if (u.pathname === '/agent') {
    const s = byId(u.searchParams.get('id'));
    if (!s) { res.writeHead(404).end('{}'); return; }
    if (s instanceof Session && !s.sub && s.floor?.path && !flag('demo')) (ship.last(s.floor.path) ? Promise.resolve() : lookAt(s.floor, false)).then(() => freshen([s.id], s.floor), () => { });
    res.writeHead(200, { 'Content-Type': TYPES['.json'] });
    res.end(JSON.stringify({ ...s.view(Date.now()), life: life.employee(s.id), ask: s.request ? card(s.request()) : null, review: review.forAgent(s.id), used: (({ mode, model, effort }) => ({ mode, model, effort }))(desk.about(s.id)), access: access.until(s.id, s.floor?.key), accessBy: access.why(s.id, s.floor?.key), queue: (queues.get(s.id) || []).map(m => ({ text: m.text, files: m.files?.length || 0 })), floor: s.floor?.key, branch: s.branch || '', cwd: s.cwd || '', helpers: helpersOf(s), taskList: s.tasks.map(({ text, status }) => ({ text, status })), files: [...s.files].reverse().slice(0, 40), events: s.events }));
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
  store.init(HOME); desk.init(HOME, roots); staff.init(HOME); workspace.init(HOME); policy.init(HOME);
  const lifeState = store.get('factory-life', freshLife());
  life = new FactoryLife({ demo: flag('demo'), state: lifeState, save: state => store.set('factory-life', state), changed: soon, nameOf: id => talk.nameOf(id) });
  team.init({ launch, busy: busyFloor, boost: p => ACTIONS.boost(p).catch(e => notice(e.message)), boostOf: k => boosts.get(k), unboost: (k, soft) => { // soft: the round that is running may finish, but no new one starts. Answers the agent still working, if any.
    const b = boosts.get(k); if (!b || b.state === 'ended') return '';
    if (soft && runner.active(b.id)) { b.state = 'ended'; b.why = 'The night was over.'; notice(`Boost on ${floorName(k)} ends after this round. The night was over.`); return b.id; }
    endBoost(b, 'The night was over.'); return '';
  }, collected: k => upcoming.on(k) && !flag('demo'), limit: () => health.view(Date.now()).limit, tokens: () => [...sessions.values()].reduce((n, s) => n + (s.tokens || 0), 0), notice, name: floorName, stop: id => { if (runner.active(id)) runner.stop(id); } }); team.recover(); review.init({ notice });
  goals.init({ launch, limit: () => health.view(Date.now()).limit, notice, name: floorName, ready: () => runner.ready(), here: k => [...floors.values()].some(f => f.key === k && f.path && !isRemoved(f)), known: id => !!byId(id) && !workspace.closed(id), changed: () => { nudge++; soon(); } }, flag('demo')); talk.init(HOME, id => goals.has(id));
  upcoming.init(HOME, { launch, notice, name: floorName, changed: () => { nudge++; soon(); }, sync: l => { for (const p of l) if (p.agent) team.ready(p.agent, p.state === 'in'); }, active: a => !!a && (runner.active(a) || preparing.has(a) || finishing.has(a)), space: a => workspace.of(a), saved: w => workspace.saved(w), rule: id => policy.rules().find(r => r.id === id)?.do, sandboxed: k => sandbox.of(k).on, landed: (k, agents) => { team.shipped(agents); team.earn(k, 40, 'reviews'); } });
  if (!flag('demo')) {
    const was = JSON.parse(JSON.stringify(store.get('live', {}))); // before persist() writes the new, empty state
    review.recover().catch(e => console.error('Review recovery: ' + e.message)).then(() => restore(was)).catch(e => notice('Couldn’t restore what was running before: ' + e.message));
    try { const mine = fs.readFileSync(path.join(__dirname, 'connect', 'hook.js')), copy = path.join(HOME, 'hook.js'); if (fs.existsSync(copy) && !fs.readFileSync(copy).equals(mine)) fs.writeFileSync(copy, mine); } catch { } // keep the connected hook up to date
    manager.init(HOME); runner.init({ home: HOME, port: PORT, onChange: soon, notice, onLimit: health.limit, onInit: desk.learn }, () => health.init({ cfg: roots[0], home: HOME, changed: soon }));
    const f = path.join(HOME, 'running.json'); fs.writeFileSync(f, JSON.stringify({ port: PORT }));
  }
  loop(); openBrowser(home); if (!flag('demo')) setTimeout(() => oldPapers().catch(e => console.error('Older documents: ' + e.message)), 4000).unref();
  // `.deployed` is written by launch.js when it installs a new commit from the stable branch, so that counts as an update too.
  const build = () => { const v = versionNow(); let d = ''; try { d = fs.readFileSync(path.join(__dirname, '.deployed'), 'utf8').trim(); } catch { } return v && v + (d ? ' ' + d.slice(0, 7) : ''); }, BUILD = build();
  let seen = ''; if (process.env.FACTORY_SUPERVISED) setInterval(() => { // updated on disk: start again with the new version, but never while someone works
    const v = build(); if (!v || v === BUILD) { seen = ''; return; } if (seen !== v) { seen = v; return; }
    if ([...runner.runs.values()].some(r => !r.ended) || preparing.size || finishing.size || [...boosts.values()].some(b => ['running', 'paused'].includes(b.state)) || team.night().active) return; console.log(`Updating to version ${v}.`); process.exit(75);
  }, 15e3).unref();
});
