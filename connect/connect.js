// Adds (or with --remove, takes out) the factory's approval hook in Claude Code's settings.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const cfg = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), file = path.join(cfg, 'settings.json');
const home = process.env.AGENT_FACTORY_HOME || path.join(os.homedir(), '.agent-factory'), hook = path.join(home, 'hook.js');
let text = '', s = {};
try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
if (text.trim()) try { s = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { console.error(`${file} isn't valid JSON, so I left it alone. Fix it and run this again.`); process.exit(1); }
const remove = process.argv.includes('--remove');
const ours = h => (h.args || []).some(a => String(a) === hook);
s.hooks ??= {};
const list = (s.hooks.PermissionRequest || []).map(g => ({ ...g, hooks: (g.hooks || []).filter(h => !ours(h)) })).filter(g => g.hooks.length);
if (!remove) {
  fs.mkdirSync(home, { recursive: true }); fs.copyFileSync(path.join(__dirname, 'hook.js'), hook);
  list.push({ matcher: '*', hooks: [{ type: 'command', command: 'node', args: [hook], timeout: 3600 }] });
}
if (list.length) s.hooks.PermissionRequest = list; else delete s.hooks.PermissionRequest;
if (!Object.keys(s.hooks).length) delete s.hooks;
fs.mkdirSync(cfg, { recursive: true });
if (text && !fs.existsSync(file + '.before-agent-factory')) fs.writeFileSync(file + '.before-agent-factory', text);
fs.writeFileSync(file, JSON.stringify(s, null, 2) + '\n');
console.log(remove ? 'Disconnected. The factory hook is gone from ' + file : 'Connected. New Claude Code sessions raise a hand when they need your approval, and you can answer in the factory.\nChanged: ' + file);
