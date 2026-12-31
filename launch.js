// Keeps the factory running: if it ever crashes, it comes back by itself, with the same key so your window still works.
// With --background it starts itself again without a window and writes what it says to factory.log in your factory folder.
'use strict';
const { spawn, execFile } = require('child_process'), path = require('path'), crypto = require('crypto'), fs = require('fs'), os = require('os');
const args = process.argv.slice(2), env = { ...process.env, FACTORY_SUPERVISED: '1' };
if (args.includes('--demo')) env.FACTORY_KEY = crypto.randomBytes(24).toString('hex'); // the real factory keeps its key in its folder
if (args.includes('--background')) {
  const home = process.env.AGENT_FACTORY_HOME || path.join(os.homedir(), '.agent-factory'), log = path.join(home, 'factory.log');
  fs.mkdirSync(home, { recursive: true });
  try { if (fs.statSync(log).size > 2e6) fs.renameSync(log, log + '.old'); } catch { }
  const out = fs.openSync(log, 'a'); fs.writeSync(out, `\n--- ${new Date().toISOString()} starting in the background\n`);
  spawn(process.execPath, [__filename, ...args.filter(a => a !== '--background' && a !== '--open')], { cwd: __dirname, detached: true, windowsHide: true, stdio: ['ignore', out, out] }).unref();
  process.exit(0);
}
const SELF = fs.readFileSync(__filename, 'utf8');
let quick = 0, child, handedOver = false;
function run(first) {
  const at = Date.now();
  child = spawn(process.execPath, [path.join(__dirname, 'server.js'), ...args.filter(a => first || a !== '--open')], { env, stdio: 'inherit', windowsHide: true });
  child.on('exit', code => {
    if (code === 0) process.exit(0);
    if (code === 75) { // updated
      let now = SELF; try { now = fs.readFileSync(__filename, 'utf8'); } catch { }
      if (now === SELF) return setTimeout(run, 500);
      handedOver = true; child = spawn(process.execPath, [__filename, ...args.filter(a => a !== '--open')], { env, stdio: 'inherit', windowsHide: true }); // this file changed too: hand over to the new one
      return child.on('exit', c => process.exit(c ?? 1));
    }
    quick = Date.now() - at < 20e3 ? quick + 1 : 0;
    if (quick > 4) { console.error('The factory keeps stopping. The reason is written above.'); process.exit(1); }
    console.log('The factory stopped unexpectedly. Restarting it…'); setTimeout(run, 1500 * (quick + 1));
  });
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { child?.kill(); process.exit(0); });
run(true);

// Automatic deploys, only in a git clone that is on the `stable` branch. CI moves that branch forward after the tests pass.
// Every few minutes: fetch, fast-forward if nothing here was changed by hand, and note the new commit in `.deployed`.
// server.js sees that note and restarts with the new code as soon as no agent is working.
const git = (...a) => new Promise(r => execFile('git', a, { cwd: __dirname, windowsHide: true, timeout: 120e3 }, (e, out) => r(e ? null : out.trim())));
let warned = '';
async function update() {
  if (handedOver || await git('rev-parse', '--abbrev-ref', 'HEAD') !== 'stable') return;
  if (await git('fetch', '--quiet', 'origin', 'stable') == null) return; // offline: try again later
  const here = await git('rev-parse', 'HEAD'), there = await git('rev-parse', 'origin/stable');
  if (!here || !there || here === there) return;
  const say = m => { if (warned !== there) console.log(m); warned = there; };
  if (await git('status', '--porcelain', '--untracked-files=no')) return say('A new version is ready, but files in this copy were changed by hand, so it was not installed. Undo them with: git checkout -- .');
  if (await git('merge', '--quiet', '--ff-only', 'origin/stable') == null) return say('A new version is ready, but it could not be installed: this copy has commits of its own.');
  fs.writeFileSync(path.join(__dirname, '.deployed'), there + '\n');
  console.log(`Downloaded version ${there.slice(0, 7)}. The factory restarts with it when no agent is working.`);
}
const EVERY = Math.max(1, Number(process.env.FACTORY_UPDATE_MINUTES) || 5) * 60e3;
setTimeout(function tick() { update().catch(() => { }).finally(() => setTimeout(tick, EVERY).unref()); }, 10e3).unref();
