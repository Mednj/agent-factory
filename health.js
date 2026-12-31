// Is Claude connected? How much of the usage limit is left? None of this costs tokens.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), runner = require('./runner');
const H = exports.state = { cli: null, signedIn: null, signInEnds: 0, checked: 0, hook: false, autostart: null, windows: {}, limit: null };
let cfg = '', home = '', changed = () => { };
const STARTUP = process.platform === 'win32' && process.env.APPDATA ? path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Agent Factory.cmd') : null;
exports.init = o => { ({ cfg, home, changed } = o); files(); exports.check(); setInterval(files, 60e3).unref(); setInterval(exports.check, 5 * 60e3).unref(); };
function files() {
  let on = false; try { const s = JSON.parse(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8').replace(/^\uFEFF/, '')); on = JSON.stringify(s.hooks?.PermissionRequest || '').includes(JSON.stringify(path.join(home, 'hook.js')).slice(1, -1)); } catch { }
  H.hook = on; H.autostart = STARTUP ? fs.existsSync(STARTUP) : null;
  try { if (H.autostart && !fs.readFileSync(STARTUP, 'utf8').includes('--background')) exports.autostart(true); } catch { } // older versions opened a window and a tab
}
const when = v => typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v) || 0;
exports.check = async () => {
  if (!runner.looked()) return; H.cli = runner.ready(); H.checked = Date.now();
  if (H.cli) try {
    const { out, err } = await runner.quick(['auth', 'status']), m = /sign-in ends between (\d{4}-\d\d-\d\d)/.exec(out + err); let j = null;
    try { j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); } catch { }
    if (j) { H.signedIn = !!j.loggedIn; H.signInEnds = when(j.loginExpiresAt); } if (m) H.signInEnds = Date.parse(m[1]);
  } catch { }
  else { H.signedIn = null; runner.find(); }
  changed();
};
function clock(s, from) { // "6:20am" or "Jan 3, 6am" as a time after `from`
  const m = /(?:([A-Z][a-z]{2}) (\d{1,2}),? (?:at )?)?(\d{1,2})(?::(\d\d))?\s*(am|pm)/i.exec(s); if (!m) return 0;
  const d = new Date(from); d.setHours(m[3] % 12 + (/pm/i.test(m[5]) ? 12 : 0), +(m[4] || 0), 0, 0);
  if (m[1]) { const k = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3; if (k >= 0) { d.setMonth(k, +m[2]); if (d < from - 864e5) d.setFullYear(d.getFullYear() + 1); } } else if (d <= from) d.setDate(d.getDate() + 1);
  return +d;
}
// Takes a usage event, or the text of an error. Returns true when it says the limit is reached.
exports.limit = (x, at = Date.now()) => {
  if (typeof x === 'string') {
    const end = /sign-in ends between (\d{4}-\d\d-\d\d)/.exec(x); if (end) H.signInEnds = Date.parse(end[1]);
    const m = /hit your ([\w -]*?) ?limit\b(?:[^\n]*?resets? ([^\n(]+))?/i.exec(x); if (!m || at < (H.limit?.at || 0)) return !!m;
    const until = m[2] ? clock(m[2], at) : 0; H.limit = { name: m[1] || 'usage', until, text: (m[2] || '').trim(), at }; changed(); return true;
  }
  let hit = false; (function walk(o, k) {
    if (!o || typeof o !== 'object') return; const type = o.rateLimitType || o.rate_limit_type || (/^(five_hour|seven_day)$/.test(k) ? k : ''), until = when(o.resetsAt ?? o.resets_at ?? 0), u = o.utilization ?? o.used_percentage;
    if (type && until) { const pct = typeof u === 'number' ? Math.round(o.used_percentage != null || u > 1.5 ? u : u * 100) : null; H.windows[type] = { pct: pct ?? (H.windows[type]?.until === until ? H.windows[type].pct : null), until, at }; if (o.status === 'rejected') { hit = true; H.limit = { name: type === 'five_hour' ? '5-hour' : type === 'seven_day' ? 'weekly' : 'usage', until, text: '', at }; } }
    for (const [k, v] of Object.entries(o)) walk(v, k);
  })(x, ''); changed(); return hit;
};
exports.worked = ts => { if (H.limit && ts > H.limit.at + 1000) H.limit = null; }; // Claude answered again
exports.view = now => {
  if (H.limit?.until && H.limit.until <= now) H.limit = null; if (H.limit && !H.limit.until && now - H.limit.at > 36e5) H.limit = null;
  const windows = {}; for (const [k, w] of Object.entries(H.windows)) if (w.until > now) windows[k] = w; return { ...H, checked: undefined, windows };
};
exports.autostart = on => {
  if (!STARTUP) throw new Error('This works on Windows only.');
  // No window and no new tab: the factory waits in the background, you open http://localhost:4747 when you want it.
  if (on) fs.writeFileSync(STARTUP, `@echo off\r\ncd /d "${__dirname.replace(/%/g, '%%')}"\r\nstart "Agent Factory" /min node launch.js --background\r\n`); else fs.rmSync(STARTUP, { force: true });
  files(); changed();
};
