// The Docker sandbox: with this on for a floor, every shell command an agent started from the factory runs inside a
// throwaway container that sees only the agent's workspace (mounted at /work), not the rest of this computer.
// The policy hook (connect/guard.js) rewrites each Bash command into `docker run … sh -c '<the command>'` before it runs.
// Containers have no network unless you allow it, fewer kernel powers, and memory, CPU and process limits.
'use strict';
const { execFile } = require('child_process'), path = require('path'), store = require('./store');
const data = () => store.get('sandbox', { floors: {} }), save = () => store.save('sandbox');
const IMAGE = 'node:22-bookworm-slim', NAME = /^[\w][\w.\-\/:@]{0,200}$/;
exports.of = floor => { const s = data().floors[floor]; return s ? { on: !!s.on, image: s.image || IMAGE, network: !!s.network } : { on: false, image: IMAGE, network: false }; };
const docker = (args, timeout = 15e3) => new Promise((ok, no) => execFile('docker', args, { windowsHide: true, timeout }, (e, out, err) => e ? no(new Error(String(err || e.message).trim().split('\n')[0] || 'Docker didn’t answer.')) : ok(String(out).trim())));
exports.ready = () => docker(['version', '--format', '{{.Server.Version}}']).then(v => v, e => { throw new Error(/not recognized|ENOENT|not found/i.test(e.message) ? 'Docker isn’t installed on this computer. Install Docker Desktop first.' : 'Docker isn’t running. Start Docker Desktop, then try again. (' + e.message + ')'); });
exports.set = async (floor, { on, image, network }) => {
  const d = data(), s = { ...exports.of(floor) };
  if (image !== undefined) { image = String(image).trim() || IMAGE; if (!NAME.test(image)) throw new Error('That isn’t a Docker image name.'); s.image = image; }
  if (network !== undefined) s.network = network === true;
  if (on !== undefined) { if (on === true) await exports.ready(); s.on = on === true; }
  d.floors[floor] = s; save(); return s;
};
const q = s => "'" + String(s).replace(/'/g, "'\\''") + "'"; // one word for the shell, whatever it holds
const fwd = p => p.split(path.sep).join('/');
// The command the agent asked for, as it runs in the container. root: the workspace; cwd: where the agent is in it.
exports.wrap = (command, { root, cwd, image = IMAGE, network = false, session = '' }) => {
  let rel = path.relative(root, cwd || root); if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) rel = '';
  const args = ['docker', 'run', '--rm', '--init', '--network', network ? 'bridge' : 'none',
    '--cap-drop', 'ALL', ...['CHOWN', 'DAC_OVERRIDE', 'FOWNER', 'SETUID', 'SETGID'].flatMap(c => ['--cap-add', c]), '--security-opt', 'no-new-privileges',
    '--pids-limit', '512', '--memory', '4g', '--cpus', '2', '--label', 'agent-factory=1', '--label', 'agent-factory.session=' + session,
    '--mount', `type=bind,source=${fwd(path.resolve(root))},target=/work`, '-w', '/work' + (rel ? '/' + fwd(rel) : ''), '-e', 'HOME=/tmp', '-e', 'CI=1',
    ...(process.platform === 'linux' && process.getuid ? ['--user', `${process.getuid()}:${process.getgid()}`] : []), image, 'sh', '-c', command];
  return 'MSYS_NO_PATHCONV=1 ' + args.map(q).join(' '); // Git Bash on Windows would otherwise rewrite /work into a Windows path
};
// When an agent's turn ends, containers it left running (a command that timed out, one in the background) go too.
exports.clean = session => docker(['ps', '-q', '--filter', 'label=agent-factory.session=' + session]).then(ids => ids && docker(['rm', '-f', ...ids.split(/\s+/)])).catch(() => { });
