// The rules: what agents started from the factory may do without asking, what needs your click, and what they never do.
// It is enforced by a hook Claude Code runs before every step (connect/guard.js), not by asking the agent nicely in its
// prompt: a step this file denies doesn't happen, whatever the agent or a file it read says.
// Full access skips every rule except the ones you mark "even with full access".
// Commands are judged from their text, which can't catch everything (a script can do anything): the Docker sandbox
// (sandbox.js) is what really keeps commands inside the workspace.
'use strict';
const path = require('path'), os = require('os'), store = require('./store');
const WIN = process.platform === 'win32';
// id, what it is, default, kept even with full access
const RULES = [
  ['read', 'Read project files', 'allow', false],
  ['edit', 'Edit its own workspace', 'allow', false],
  ['test', 'Run unit tests', 'allow', false],
  ['install', 'Install dependencies', 'ask', false],
  ['secrets', 'Access credentials', 'deny', true],
  ['push', 'Push to GitHub', 'ask', false],
  ['deploy', 'Deploy or publish', 'ask', false],
  ['outside', 'Change files outside its workspace', 'deny', false],
];
const DO = ['allow', 'ask', 'deny'];
exports.RULES = RULES.map(([id, label]) => ({ id, label }));
let home = path.join(os.homedir(), '.agent-factory'); exports.init = h => { home = h; };
const data = () => store.get('policy', { rules: {}, log: [] });
exports.rules = () => { const d = data(); return RULES.map(([id, label, def, hard]) => ({ id, label, do: DO.includes(d.rules[id]?.do) ? d.rules[id].do : def, hard: typeof d.rules[id]?.hard === 'boolean' ? d.rules[id].hard : hard, def, defHard: hard })); };
exports.set = (id, change) => {
  const r = RULES.find(r => r[0] === id); if (!r) throw new Error('Unknown rule.'); const d = data(), now = d.rules[id] || {};
  if (change.do !== undefined) { if (!DO.includes(change.do)) throw new Error('Choose allow, ask or deny.'); now.do = change.do; }
  if (change.hard !== undefined) now.hard = change.hard === true;
  d.rules[id] = now; store.save('policy');
};
exports.reset = () => { data().rules = {}; store.save('policy'); };
exports.note = e => { const d = data(), l = d.log; if (l[0] && l[0].agent === e.agent && l[0].detail === e.detail && Date.now() - l[0].at < 3000) return; l.unshift({ at: Date.now(), ...e }); l.length = Math.min(l.length, 300); store.save('policy'); };
exports.log = () => data().log.slice(0, 100);

/* ---------- what a step is ---------- */
const low = s => WIN ? s.toLowerCase() : s;
const inside = (p, root) => { const r = path.relative(low(path.resolve(root)), low(p)); return r === '' || (!!r && !r.startsWith('..') && !path.isAbsolute(r)); };
// Files that hold keys, tokens and passwords. Examples and templates of them are fine.
const SECRET_FILE = [
  /(^|[\\/])\.env(\.(?!example$|sample$|template$|dist$|defaults?$)[\w.-]+)?$/i,
  /\.(pem|key|p12|pfx|keystore|jks|kdbx|ppk|asc)$/i,
  /(^|[\\/])id_(rsa|dsa|ecdsa|ed25519)$/i,
  /(^|[\\/])\.(ssh|aws|gnupg|azure|kube|docker|gcloud)([\\/]|$)/i,
  /(^|[\\/])(\.npmrc|\.yarnrc\.yml|\.pypirc|\.netrc|_netrc|\.git-credentials|\.htpasswd|\.credentials\.json|credentials(\.json)?|secrets?\.(json|ya?ml|toml|txt)|service[-_]account.*\.json)$/i,
  /(^|[\\/])gh[\\/]hosts\.yml$/i,
];
// The factory's own folder holds its key and these rules: with them an agent could give itself full access.
// Only the agents' workspaces and the files you attach live there too, and those are theirs to use.
const factory = p => inside(p, home) && !inside(p, path.join(home, 'worktrees')) && !inside(p, path.join(home, 'uploads'));
const secretPath = (p, base = '') => !!p && (SECRET_FILE.some(r => r.test(p)) || (!!base || path.isAbsolute(p)) && factory(path.resolve(base, p)));
const SECRET_CMD = [/\bprintenv\b/, /^\s*(env|set|Get-ChildItem\s+env:|gci\s+env:|dir\s+env:)\s*$/i, /\bgh\s+auth\s+(token|status\s+.*-t)\b/, /\bgit\s+credential\b/, /\bsecurity\s+find-(generic|internet)-password\b/, /\bcmdkey\b/, /\bGet-StoredCredential\b/i,
  /\$\{?(env:)?\w*(TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE_KEY|CREDENTIALS?)\w*\}?/i, /\baws\s+configure\s+(get|export)/, /\bgcloud\s+auth\s+print-/, /\bnpm\s+token\b/, /\.agent-factory(?![\\/]+(worktrees|uploads)([\\/]|\b))/i];

// Splits a command line into words, roughly as a shell would. Good enough to recognise commands, not to run them.
function words(s) { const out = []; let w = '', q = ''; for (const c of s) { if (q) { if (c === q) q = ''; else w += c; } else if (c === '"' || c === "'") q = c; else if (/\s/.test(c)) { if (w) out.push(w), w = ''; } else w += c; } if (w) out.push(w); return out; }
// The program and its first real argument, after env assignments, sudo and the options git takes before its command.
function head(seg) {
  let w = words(seg); while (w.length && /^\w+=/.test(w[0])) w.shift(); while (['sudo', 'command', 'exec', 'time', 'nice', '&', 'call'].includes(w[0])) w.shift();
  if (!w.length) return null; w[0] = w[0].replace(/^.*[\\/]/, '').replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();
  if (w[0] === 'git') { const r = []; for (let i = 1; i < w.length; i++) { if (['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(w[i])) { i++; continue; } if (w[i].startsWith('-')) continue; r.push(...w.slice(i)); break; } w = ['git', ...r]; }
  return w;
}
const ANY = (w, ...l) => l.includes(w);
function stepOf(seg) { // one simple command: install, push, deploy, test, neutral, or null (something else)
  const w = head(seg.replace(/^[\s({]+|[\s)}]+$/g, '')); if (!w) return 'neutral'; const [p, a = '', b = ''] = w, rest = w.slice(1).join(' ');
  if (ANY(p, 'cd', 'pushd', 'popd', 'set', 'pwd', 'true') || (p === 'set-location')) return 'neutral';
  // deploy and publish
  const script = /^(deploy|release|publish)(:|$)/;
  if (ANY(p, 'npm', 'pnpm', 'yarn', 'bun') && (a === 'publish' || (a === 'npm' && b === 'publish') || (a === 'run' && script.test(b)) || script.test(a))) return 'deploy';
  if ((ANY(p, 'cargo', 'poetry', 'flit', 'hatch') && a === 'publish') || (p === 'twine' && a === 'upload') || (p === 'gem' && a === 'push') || (p === 'docker' && a === 'push') || (p === 'dotnet' && a === 'nuget' && b === 'push')) return 'deploy';
  if ((p === 'vercel' && (!a || ANY(a, 'deploy', '--prod', 'promote', 'alias'))) || (ANY(p, 'netlify', 'firebase', 'fly', 'flyctl', 'serverless', 'sls', 'railway', 'render') && ANY(a, 'deploy', 'up', 'publish')) || p === 'surge') return 'deploy';
  if ((p === 'wrangler' && ANY(a, 'deploy', 'publish')) || (p === 'kubectl' && ANY(a, 'apply', 'rollout', 'set', 'delete', 'replace', 'scale', 'patch')) || (p === 'helm' && ANY(a, 'install', 'upgrade', 'uninstall')) || (p === 'terraform' && ANY(a, 'apply', 'destroy')) || (p === 'pulumi' && ANY(a, 'up', 'destroy')) || (p === 'heroku' && /\b(deploy|releases|container:release)\b/.test(rest))) return 'deploy';
  if (ANY(p, 'aws', 'gcloud', 'az', 'eb', 'cdk', 'sam') && /\b(deploy|publish|webapp\s+up|s3\s+(sync|cp|mv)\s.*s3:\/\/|update-function-code)\b/.test(rest)) return 'deploy';
  if (p === 'gh' && a === 'release' && ANY(b, 'create', 'upload', 'edit')) return 'deploy';
  // push to GitHub (or any remote)
  if (p === 'git' && a === 'push') return 'push';
  if (p === 'gh' && ((a === 'pr' && ANY(b, 'create', 'merge', 'ready')) || (a === 'repo' && ANY(b, 'create', 'sync', 'fork', 'delete', 'edit')) || (a === 'api' && /-X\s*(POST|PUT|PATCH|DELETE)|--method\s+(POST|PUT|PATCH|DELETE)/i.test(rest)))) return 'push';
  // install dependencies
  if (ANY(p, 'npm', 'pnpm', 'bun') && ANY(a, 'i', 'install', 'add', 'ci', 'update', 'up', 'upgrade', 'link')) return 'install';
  if (p === 'yarn' && (!a || ANY(a, 'install', 'add', 'upgrade', 'up', 'dlx'))) return 'install';
  if (ANY(p, 'pip', 'pip3', 'pipx') && ANY(a, 'install', 'download')) return 'install';
  if (/^python[\d.]*$|^py$/.test(p) && a === '-m' && ANY(b, 'pip', 'ensurepip')) return 'install';
  if ((p === 'uv' && (ANY(a, 'add', 'sync', 'tool') || (a === 'pip' && b === 'install'))) || (ANY(p, 'poetry', 'pipenv', 'pdm', 'conda', 'mamba') && ANY(a, 'install', 'add', 'update', 'sync'))) return 'install';
  if ((p === 'cargo' && ANY(a, 'add', 'install', 'update')) || (p === 'go' && ANY(a, 'get', 'install')) || (p === 'gem' && a === 'install') || (p === 'bundle' && (!a || ANY(a, 'install', 'add', 'update'))) || (p === 'composer' && ANY(a, 'install', 'require', 'update'))) return 'install';
  if ((p === 'dotnet' && (a === 'restore' || (a === 'add' && /\bpackage\b/.test(rest)) || (a === 'tool' && b === 'install'))) || (p === 'deno' && ANY(a, 'install', 'add'))) return 'install';
  if (ANY(p, 'apt', 'apt-get', 'brew', 'choco', 'winget', 'scoop', 'dnf', 'yum', 'pacman', 'apk', 'zypper', 'port', 'snap') && ANY(a, 'install', 'add', 'upgrade', '-S', '-Syu')) return 'install';
  if (/^install-(module|package|script)$/.test(p)) return 'install';
  if (p === 'npx' && !/^(jest|vitest|mocha|ava|tap|playwright|cypress|tsc|eslint|prettier)$/.test(a.replace(/@.*$/, ''))) return 'install'; // npx downloads what it runs
  // unit tests
  if (ANY(p, 'npm', 'pnpm', 'bun', 'yarn') && (ANY(a, 'test', 't') || (a === 'run' && /^test(:[\w-]+)?$/.test(b)) || /^test:[\w-]+$/.test(a))) return 'test';
  if ((ANY(p, 'npx', 'pnpx') || (p === 'pnpm' && a === 'exec') || (p === 'yarn' && a !== 'test')) && /^(jest|vitest|mocha|ava|tap)$/.test((p === 'pnpm' ? b : a).replace(/@.*$/, ''))) return 'test';
  if (ANY(p, 'jest', 'vitest', 'mocha', 'ava', 'pytest', 'tox', 'nox', 'rspec', 'phpunit', 'ctest')) return 'test';
  if (/^python[\d.]*$|^py$/.test(p) && a === '-m' && ANY(b, 'pytest', 'unittest')) return 'test';
  if (p === 'node' && (a === '--test' || /^(\.[\\/])?(test|tests|spec|__tests__)[\\/][\w./\\-]+\.[cm]?js$/.test(a))) return 'test';
  if (ANY(p, 'go', 'cargo', 'dotnet', 'deno', 'swift', 'mix', 'zig') && a === 'test') return 'test';
  if (ANY(p, 'mvn', 'mvnw', 'gradle', 'gradlew', 'make', 'rake', 'sbt') && ANY(a, 'test', 'check')) return 'test';
  if (p === 'bundle' && a === 'exec' && ANY(b, 'rspec', 'rake')) return 'test';
  if (p === 'invoke-pester') return 'test';
  return null;
}
const ORDER = ['secrets', 'deploy', 'push', 'install', 'outside']; // the strictest step of a command decides
function command(cmd, base = '') {
  const c = String(cmd || ''), segs = c.split(/&&|\|\||;|\r?\n|\||(?<![<>&])&(?![>&])/); // a single & starts another command too, but 2>&1 and &> belong to theirs
  if (segs.some(s => SECRET_CMD.some(r => r.test(s))) || words(c).some(w => /[\\/.]/.test(w) && !/^\w+:\/\//.test(w) && secretPath(w.replace(/^[<>|&(]+|[;,)]+$/g, '').replace(/^~(?=[\\/])/, os.homedir()), base))) return 'secrets';
  const steps = segs.map(stepOf), worst = ORDER.find(k => steps.includes(k)); if (worst) return worst;
  // tests run without asking only when that's all the line does: no other command, no $( ), no writing into files
  if (steps.includes('test') && steps.every(s => s === 'test' || s === 'neutral') && !/\$\(|`|>(?!\s*(&\d|\/dev\/null|\$null|nul\b))/i.test(c)) return 'test';
  return null;
}
const FILE_READ = new Set(['Read', 'NotebookRead', 'Glob', 'Grep', 'LS']), FILE_EDIT = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']), SHELL = new Set(['Bash', 'PowerShell']);
// What kind of step this is, for the rules: one of RULES' ids, or '' when no rule is about it.
exports.kind = (tool, input, { roots = [], cwd = '' } = {}) => {
  const i = input && typeof input === 'object' ? input : {}, where = roots.length ? roots : [cwd].filter(Boolean), base = cwd || where[0] || process.cwd();
  if (SHELL.has(tool)) return command(i.command, base) || '';
  const p = i.file_path || i.notebook_path || i.path || '', full = p ? path.resolve(base, p) : base, mine = where.some(r => inside(full, r));
  if (FILE_READ.has(tool)) { const glob = tool === 'Glob' ? i.pattern : tool === 'Grep' ? i.glob : ''; if ((p && secretPath(full, base)) || (typeof glob === 'string' && secretPath(glob))) return 'secrets'; return mine ? 'read' : ''; }
  // Claude Code's own settings and helper descriptions count as outside: a hook or an allow rule written there would get around these rules.
  if (FILE_EDIT.has(tool)) { if (!p) return ''; if (secretPath(full, base)) return 'secrets'; return mine && !/(^|[\\/])\.claude[\\/](settings(\.local)?\.json$|hooks[\\/]|agents[\\/])/i.test(full) ? 'edit' : 'outside'; }
  return '';
};
// The answer for one step: allow, ask, deny or '' (no rule: Claude Code and your permission mode decide, as before).
// mode is the agent's permission mode. "Ask me first" and "Plan first" are your choice for that agent, so a rule that
// allows only skips the question where the mode itself wouldn't ask anyway: reads always, edits and tests in the other modes.
exports.decide = ({ tool, input, roots, cwd, full = false, mode = '' }) => {
  const kind = exports.kind(tool, input, { roots, cwd }); if (!kind) return { kind, decision: '' };
  const r = exports.rules().find(r => r.id === kind), label = r.label; let decision = r.do, by = 'rule';
  if (full && !r.hard && decision !== 'allow') { decision = 'allow'; by = 'full'; }
  if (decision === 'allow' && kind !== 'read' && (mode === 'plan' || (mode === 'default' && by !== 'full'))) return { kind, label, decision: '', by };
  return { kind, label, decision, by, hard: r.hard };
};
exports.reason = d => d.decision === 'deny' ? `Agent Factory policy: "${d.label}" is not allowed for agents${d.hard ? ', even with full access' : ''}. Don't try to do it another way; tell the user what you needed and why.` : d.decision === 'ask' ? `Agent Factory policy: "${d.label}" needs the user's approval.` : `Agent Factory policy: "${d.label}" is allowed.`;
exports._test = { command, stepOf, words, secretPath };
