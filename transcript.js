// Claude Code's session files (~/.claude/projects/*/*.jsonl) and its `--output-format stream-json` lines are internal
// formats: they change between Claude Code versions without notice. Everything the factory reads from them goes
// through this file, which turns each line into one stable shape. The rest of the factory never reads a raw line.
//
// When Claude Code changes its format: add an adapter below for the versions that need it, add a sample of the new
// lines to test/fixtures/, and add its version to TESTED. test/unit/transcript.test.js checks every fixture.
// What can't be read is counted, not thrown away silently: drift() says so, and the server shows it as a warning.
'use strict';

// Claude Code versions (major.minor) whose lines are in test/fixtures and pass the tests.
const TESTED = exports.TESTED = ['2.1'];

const str = v => typeof v === 'string' ? v : '', obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const ver = s => (/^(\d+)\.(\d+)/.exec(str(s)) || []).slice(1, 3).map(Number);
const older = (a, b) => a[0] - b[0] || a[1] - b[1]; // compares [major, minor]

function block(b) { // one piece of a message; null for kinds the factory doesn't use (thinking, images…)
  if (!b || typeof b !== 'object') return null;
  if (b.type === 'text') return { type: 'text', text: str(b.text) };
  if (b.type === 'tool_use') return b.id && b.name ? { type: 'tool_use', id: String(b.id), name: String(b.name), input: obj(b.input) } : (seen.bad++, null);
  if (b.type === 'tool_result') return b.tool_use_id ? { type: 'tool_result', tool_use_id: String(b.tool_use_id), content: b.content, is_error: !!b.is_error } : (seen.bad++, null);
  return null;
}

// Adapters, newest first. `from` is the first Claude Code version (major.minor) the adapter reads; lines without a
// version (very old files, or a future format that drops it) use the newest one.
const ADAPTERS = [
  {
    from: [1, 0], read(e) { // the format from Claude Code 1.0 to at least 2.1
      const m = obj(e.message), c = m.content, usage = obj(m.usage);
      return {
        type: str(e.type), subtype: str(e.subtype), ts: Date.parse(e.timestamp) || 0, cwd: str(e.cwd), branch: str(e.gitBranch),
        customTitle: str(e.customTitle), aiTitle: str(e.aiTitle), sidechain: !!e.isSidechain, meta: !!e.isMeta, compact: !!e.isCompactSummary,
        apiError: !!e.isApiErrorMessage || m.model === '<synthetic>', turnEnd: e.type === 'system' && e.subtype === 'turn_duration',
        message: {
          id: str(m.id), model: str(m.model), stop: str(m.stop_reason), output: Number.isFinite(usage.output_tokens) ? usage.output_tokens : 0,
          blocks: typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c.map(block).filter(Boolean) : [],
        },
      };
    },
  },
];
const seen = { lines: 0, bad: 0, versions: new Map() };

// One line of a session file, already parsed from JSON. Answers null for lines the factory has no use for.
exports.adapt = raw => {
  if (!raw || typeof raw !== 'object') { seen.bad++; return null; }
  seen.lines++; const v = str(raw.version); if (v) seen.versions.set(v, (seen.versions.get(v) || 0) + 1);
  const a = ADAPTERS.find(a => { const x = ver(v); return !x.length || older(x, a.from) >= 0; }) || ADAPTERS[ADAPTERS.length - 1], e = a.read(raw);
  if ((e.type === 'user' || e.type === 'assistant') && !raw.message) { seen.bad++; return null; } // the heart of the format moved: count it
  return e;
};

// A line of a session file that isn't even JSON.
exports.unreadable = () => { seen.lines++; seen.bad++; };

// One line of `claude -p --output-format stream-json`. Answers what the runner needs, or null.
exports.stream = raw => {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.type === 'system' && raw.subtype === 'init') return { kind: 'init', commands: Array.isArray(raw.slash_commands) ? raw.slash_commands.filter(s => typeof s === 'string') : null };
  if (raw.type === 'rate_limit_event') return { kind: 'limit', raw };
  // earlier: what was answered before background work (a helper, say) started one more turn, oldest first
  if (raw.type === 'result') return { kind: 'result', text: str(raw.result) || (raw.result == null ? '' : String(raw.result)), error: !!raw.is_error, ...(Array.isArray(raw.earlier_results) ? { earlier: raw.earlier_results.filter(s => typeof s === 'string') } : {}) };
  // the names of steps that have run, so the runner can tell when Claude Code skipped the factory's rules
  if (raw.type === 'assistant' || raw.type === 'user') { const l = Array.isArray(raw.message?.content) ? raw.message.content : [], start = l.filter(b => b?.type === 'tool_use' && b.id).map(b => [String(b.id), str(b.name)]), end = l.filter(b => b?.type === 'tool_result' && b.tool_use_id && !b.is_error).map(b => String(b.tool_use_id)); return start.length || end.length ? { kind: 'steps', start, end } : null; }
  return null;
};

// What the factory has seen since it started: the newest Claude Code version, whether that version is tested,
// and how many lines it couldn't read. Shown as a warning when something looks off.
exports.drift = () => {
  const vs = [...seen.versions.keys()].sort((a, b) => older(ver(b), ver(a))), newest = vs[0] || '';
  const untested = !!newest && !TESTED.includes(ver(newest).join('.'));
  return { newest, untested, lines: seen.lines, bad: seen.bad, warn: untested || (seen.bad > 20 && seen.bad > seen.lines / 50) };
};
exports.reset = () => { seen.lines = 0; seen.bad = 0; seen.versions.clear(); }; // for tests
