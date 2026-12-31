// Runs Claude Code for the factory's buttons: agents, boosts, briefings and the sign-in check.
'use strict';
const { spawn, execFile } = require('child_process'), fs = require('fs'), path = require('path'), transcript = require('./transcript');
const WIN = process.platform === 'win32', MODES = ['default', 'acceptEdits', 'auto', 'plan'], MODELS = ['', 'fable', 'opus', 'sonnet', 'haiku'], EFFORT = ['', 'low', 'medium', 'high', 'xhigh', 'max'], UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const runs = new Map(); // session id -> { child, ended, stopped, limited }
let exe = null, looked = false, settings = '', port = 0, onChange = () => { }, notice = () => { }, onLimit = () => { }, onInit = () => { };
exports.check = ({ mode, model = '', effort = '' }) => { if (!MODES.includes(mode) || !MODELS.includes(model) || !EFFORT.includes(effort)) throw new Error('That request isn’t valid.'); };
exports.runs = runs; exports.ready = () => !!exe; exports.looked = () => looked;
exports.init = (o, then) => {
  ({ port, onChange, notice, onLimit, onInit } = o); settings = path.join(o.home, 'run-settings.json');
  fs.mkdirSync(o.home, { recursive: true });
  // PreToolUse: the factory's rules (policy.js) see every step first. PermissionRequest: what still needs you waits in the factory.
  fs.writeFileSync(settings, JSON.stringify({ hooks: { PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: 'node', args: [path.join(__dirname, 'connect', 'guard.js')], timeout: 30 }] }], PermissionRequest: [{ matcher: '*', hooks: [{ type: 'command', command: 'node', args: [path.join(__dirname, 'connect', 'hook.js')], timeout: 3600 }] }] } }));
  exports.find(then);
};
exports.find = then => execFile(WIN ? 'where' : 'which', ['claude'], { windowsHide: true }, (e, out) => { // Windows lists several: prefer the .exe, then the .cmd
  const l = String(out || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  exe = (WIN ? l.find(f => /\.exe$/i.test(f)) || l.find(f => /\.(cmd|bat)$/i.test(f)) : l[0]) || null; looked = true; onChange(); then?.();
});
// Every argument here is written by the factory. Text from you or a project only ever goes in through stdin.
function claude(args, opt) {
  const shell = WIN && !/\.exe$/i.test(exe), env = { ...process.env, AGENT_FACTORY_PORT: String(port) };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'FACTORY_KEY', 'FACTORY_SUPERVISED']) delete env[k];
  return spawn(shell ? `"${exe}"` : exe, shell ? args.map(a => `"${a}"`) : args, { env, shell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], detached: !WIN, ...opt });
}
exports.quick = (args, { cwd, input = '', timeout = 30e3 } = {}) => new Promise((ok, no) => { // a short command, answered with its output
  if (!exe) return no(new Error('Claude Code isn’t installed as a command on this computer.'));
  const c = claude(args, { cwd }); let out = '', err = ''; const t = setTimeout(() => { kill(c); no(new Error('Claude Code took too long to answer.')); }, timeout);
  c.stdout.on('data', d => out += d); c.stderr.on('data', d => err += d); c.stdin.on('error', () => { }); c.on('error', e => { clearTimeout(t); no(e); });
  c.on('close', code => { clearTimeout(t); ok({ code, out, err }); }); c.stdin.end(input);
});
function kill(c) {
  if (WIN) spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => c.kill());
  else try { process.kill(-c.pid, 'SIGTERM'); } catch { c.kill(); }
}
const active = id => { const r = runs.get(id); return !!r && !r.ended; };
exports.active = active;
exports.run = ({ id, cwd, text, mode, model = '', effort = '', dirs = [], resume, done }) => {
  if (!exe) throw new Error('Claude Code isn’t installed as a command on this computer, so I can’t start agents from here.');
  if (!UUID.test(id)) throw new Error('That request isn’t valid.'); exports.check({ mode, model, effort });
  if (active(id)) throw new Error('This agent is still busy.');
  if (!fs.existsSync(cwd)) throw new Error('The project folder is gone: ' + cwd);
  dirs = dirs.filter(d => fs.existsSync(d)); const child = claude([...(dirs.length ? ['--add-dir', ...dirs] : []), ...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : []), '-p', '--output-format', 'stream-json', '--verbose', resume ? '--resume' : '--session-id', id, '--permission-mode', mode, '--settings', settings], { cwd });
  const r = { child, ended: 0, stopped: false, limited: false, result: '', cwd, dirs, mode }; runs.set(id, r); // cwd and dirs: the agent's workspace, for the rules
  let tail = '', rest = '', failed = false;
  child.stdout.setEncoding('utf8'); child.stdout.on('data', d => {
    rest += d; for (let i; (i = rest.indexOf('\n')) >= 0;) {
      const l = rest.slice(0, i); rest = rest.slice(i + 1); let e; try { e = transcript.stream(JSON.parse(l)); } catch { if (l.trim()) tail = (tail + l + '\n').slice(-600); continue; }
      if (e?.kind === 'init' && e.commands) onInit(cwd, e.commands);
      if (e?.kind === 'limit') onLimit(e.raw);
      if (e?.kind === 'result') { r.result = e.text; failed = e.error; if (failed) { tail = r.result; if (onLimit(r.result)) r.limited = true; } }
    }
  });
  child.stderr.on('data', d => { tail = (tail + d).slice(-600); }); child.stdin.on('error', () => { });
  const end = (code, why) => {
    if (r.ended) return; r.ended = Date.now(); if (why && onLimit(why)) r.limited = true;
    if (!r.stopped && !r.limited && (code || failed) && !done) notice('An agent stopped with a problem: ' + (why || 'no details given'));
    onChange(); done?.({ ok: !code && !failed, stopped: r.stopped, limited: r.limited, text: r.result, why });
  };
  child.on('error', e => end(1, e.message)); child.on('close', code => end(code, code || failed ? tail.trim() : ''));
  child.stdin.end(text);
};
exports.stop = id => { const r = runs.get(id); if (!r || r.ended) throw new Error('Only a working agent that you started or messaged here can be stopped here.'); r.stopped = true; kill(r.child); };
exports.window = (args, cwd) => { // a visible terminal, for things only you can do
  if (!WIN) throw new Error('Open a terminal and run: ' + ['claude', ...args].join(' '));
  spawn('cmd.exe', ['/k', 'claude', ...args], { cwd, detached: true, stdio: 'ignore', env: (({ FACTORY_KEY, ...e }) => e)(process.env) }).on('error', e => notice(e.message)).unref();
};
process.on('exit', () => { for (const r of runs.values()) if (!r.ended) { r.stopped = true; kill(r.child); } });
