// Factory Life uses the existing panel, navigation and order key. Generated content is always text.
import { order } from './orders.js';
import { rect, text, plate, V, LINE, putPerson, still } from './art.js';
import { sayLocal, canSpeak } from './voice.js';
import { lifePlayback, canSpeak as canEmployeeSpeak, specialistPlans } from './life-stage.js';
const el = (tag, cls, ...children) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...children.filter(x => x != null)); return e; };
const stamp = at => new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const mib = n => n == null ? 'unavailable' : (n / 1048576).toFixed(0) + ' MiB';
const section = (name, ...children) => el('section', '', el('h3', '', name), ...children);
function button(label, run, refresh, cls = '') {
  const b = el('button', cls, label); b.type = 'button';
  b.onclick = async () => {
    b.disabled = true;
    try { await run(); document.getElementById('p-msg').textContent = ''; }
    catch (e) { document.getElementById('p-msg').textContent = e.message; }
    finally { b.disabled = false; refresh(); }
  };
  return b;
}
function field(form, label, name, value, range) {
  const input = el('input'); input.name = name; input.value = value; input.type = range ? 'number' : 'text';
  if (range) { input.min = range[0]; input.max = range[1]; input.step = range[2] || 1; }
  const l = el('label', '', el('span', '', label), input); form.append(l); return input;
}
function configuration(d, refresh, can) {
  const cfg = d.settings, f = el('form', 'life-settings');
  field(f, 'Ollama address on this computer', 'endpoint', cfg.endpoint);
  const select = el('select'); select.name = 'model'; select.setAttribute('aria-label', 'Local model');
  const models = d.provider.models;
  if (!models.some(m => m.name === cfg.model)) select.append(Object.assign(el('option', '', cfg.model + ' (not detected)'), { value: cfg.model }));
  for (const m of models) select.append(Object.assign(el('option', '', m.name + (!m.local ? ' (cloud model unavailable)' : '')), { value: m.name, disabled: !m.local }));
  select.value = cfg.model; f.append(el('label', '', el('span', '', 'Local model'), select));
  for (const [label, name, range] of [
    ['Context tokens', 'contextSize', [1024, 8192]], ['Maximum output tokens', 'outputLength', [64, 1024]], ['Temperature', 'temperature', [0, 1.5, 0.05]],
    ['Keep model loaded after use (seconds)', 'keepAlive', [0, 600]], ['Request timeout (seconds)', 'timeout', [10, 300]],
    ['Minimum time between automatic generations (seconds)', 'frequency', [30, 3600]], ['Casual conversation after inactivity (seconds)', 'idleFrequency', [60, 7200]], ['Humor', 'humor', [0, 1, 0.05]],
  ]) field(f, label, name, cfg[name], range);
  const yieldInput = Object.assign(el('input'), { name: 'yieldWhileBusy', type: 'checkbox', checked: cfg.yieldWhileBusy });
  f.append(el('label', 'life-check', yieldInput, 'Defer automatic inference while engineering agents work'));
  const submit = el('button', 'yes', 'Save local settings'); submit.type = 'submit'; f.append(submit);
  for (const input of f.elements) input.disabled = !can;
  f.onsubmit = async e => {
    e.preventDefault(); const data = new FormData(f), patch = {};
    for (const key of ['endpoint', 'model']) patch[key] = data.get(key);
    for (const key of ['contextSize', 'outputLength', 'temperature', 'keepAlive', 'timeout', 'frequency', 'idleFrequency', 'humor']) patch[key] = Number(data.get(key));
    patch.yieldWhileBusy = yieldInput.checked; submit.disabled = true;
    try { await order('life_settings', { settings: patch }); document.getElementById('p-msg').textContent = 'Local settings saved.'; }
    catch (err) { document.getElementById('p-msg').textContent = err.message; }
    finally { submit.disabled = false; refresh(); }
  };
  return f;
}
function conversation(h, goTo) {
  if (!h.lines) return reportView(h, goTo);
  const box = el('article', 'life-entry', el('div', 'life-meta', stamp(h.at) + ' · Fictional office dialogue · ' + h.model));
  for (const l of h.lines || []) {
    const name = el('button', 'link', l.name); name.type = 'button'; name.onclick = () => goTo(h.floor, null, 'life:employee:' + l.employee);
    box.append(el('p', '', name, ': “' + l.text + '”'));
  }
  const facts = el('details', '', el('summary', '', 'Observed facts behind this fiction'));
  facts.append(...(h.facts.length ? h.facts.map(f => el('p', 'dim', f.fact)) : [el('p', 'dim', 'Casual conversation. No project event is claimed.')]));
  box.append(button('Watch this conversation on the floor', () => { lifePlayback.replay(h); goTo(h.floor); }, () => {}), facts); return box;
}
function reportView(h, goTo) {
  const box = el('article', 'life-entry', el('div', 'life-meta', stamp(h.at) + ' · ' + h.label + ' · ' + h.model), el('h3', '', h.headline));
  box.append(...(h.paragraphs || []).map(p => el('p', '', p)));
  if (h.advisory) box.append(el('p', 'dim', 'Speculative advice only. This report cannot change workflows, settings or permissions.'));
  if (h.fictionalFine) box.append(el('p', 'dim', `Fictional fine: ${h.fictionalFine.amount} ${h.fictionalFine.unit}. ${h.fictionalFine.reason}. No real payment or penalty.`));
  if (h.fictionalEvent) box.append(el('p', 'dim', 'Fictional event: ' + h.fictionalEvent.label + '. Real work continues normally.'));
  if (h.ceremony) box.append(el('p', '', `${h.ceremony.name}: ${h.ceremony.award}, ${h.ceremony.period}. Based on simulation participation, not job performance.`));
  if (h.agent === 'radio' && canSpeak) box.append(button('Read with a local voice', () => {
    if (!sayLocal('Fictional Factory Radio. ' + h.headline + '. ' + h.paragraphs.join(' '))) throw new Error('No matching local system voice is available. The radio remains text-only.');
  }, () => {}));
  for (const q of h.interview || []) box.append(el('p', '', `Fictional interview · ${q.name}: “${q.text}”`));
  const facts = el('details', '', el('summary', '', 'Observed evidence (separate from commentary)'));
  facts.append(...(h.facts.length ? h.facts.map(f => el('p', 'dim', f.ref + ': ' + f.fact)) : [el('p', 'dim', 'No real milestone is claimed.')])); box.append(facts); return box;
}
function employeeView(p, d, goTo) {
  if (!p) return el('p', '', 'This employee is no longer in simulation memory.');
  const traits = el('dl', 'life-traits');
  for (const [k, n] of Object.entries(p.traits)) traits.append(el('div', '', el('dt', '', k), el('dd', '', n + '/100')));
  return el('div', '', el('p', 'lead', `${p.name} · ${p.role} · ${p.department}`),
    el('p', 'dim', 'Fictional personality. It never changes this employee’s real responsibilities or permissions.'), traits,
    el('p', '', 'Style: ' + p.style + '. Favorite topics: ' + p.topics.join(', ') + '.'),
    el('p', '', `${p.interactions} fictional interactions. ${p.xp} culture XP. Reputation ${p.reputation}. Satisfaction ${p.satisfaction}/100. Fictional title: ${p.title}.`),
    el('p', 'dim', p.summary || 'No fictional memories yet.'),
    section('Fictional relationships', ...(p.relationships.length ? p.relationships.map(r => el('p', '', `${r.name}: ${r.kind} · affinity ${r.affinity}`)) : [el('p', 'dim', 'New colleagues. Relationships grow through fictional interactions.')])),
    p.awards.length ? section('Culture awards', ...p.awards.map(a => el('p', '', '✦ ' + a))) : null,
    section('Recent interactions', ...d.history.filter(h => (h.lines || h.interview)?.some(l => l.employee === p.id)).slice(-6).reverse().map(h => conversation(h, goTo))));
}
export async function lifePanel({ item, keep, can, refresh, goTo }) {
  const response = await fetch('/life'); if (!response.ok) throw new Error('Factory Life is unavailable.');
  const d = await response.json(), cfg = d.settings, p = d.provider;
  const signature = JSON.stringify([item, d, can, keep.lifeFilter?.value]);
  if (item?.startsWith('employee:')) return ['Employee personality', [button('← Factory Life', () => goTo('#ceo', null, 'life'), refresh), employeeView(d.profiles.find(p => p.id === item.slice(9)), d, goTo)], signature];
  const action = (label, what, body, cls) => button(label, () => order(what, body), refresh, cls);
  const controls = el('div', 'row');
  if (can) controls.append(action(cfg.enabled ? 'Disable Factory Life' : 'Enable Factory Life', 'life_settings', { settings: { enabled: !cfg.enabled } }, cfg.enabled ? '' : 'yes'),
    action(cfg.paused ? 'Resume inference' : 'Pause inference', 'life_settings', { settings: { paused: !cfg.paused } }),
    button('Refresh model list', async () => { await order('life_check'); delete keep.lifeForm; }, refresh));
  const activity = p.active ? `Local inference: ${p.active.agent}, started ${stamp(p.active.at)}` : cfg.paused ? 'Local inference is paused.' : !cfg.enabled ? 'Factory Life is off.' : d.deferred ? d.deferredReason : 'Local inference is idle.';
  const connection = p.state === 'connected' ? `Ollama connected · ${p.models.filter(m => m.local).length} local models` : p.state === 'checking' ? 'Checking Ollama…' : 'Ollama unavailable';
  const watchFloor = d.profiles.find(p => !p.id.startsWith('manager:'))?.floor;
  const body = [el('p', 'lead', 'Office stories, powered by your local model.'),
    el('p', 'dim', 'Dialogue is fiction. Observed activity is listed separately. Culture never changes real tasks, permissions or engineering decisions.'),
    button('Watch the staff on the factory floor', () => { const h = d.history.findLast(h => h.lines?.length && h.floor === watchFloor); if (h) lifePlayback.replay(h); goTo(watchFloor || '#ceo'); }, refresh, 'yes'),
    el('p', 'dim', d.demo ? 'Demo: fictional staff take breaks and specialists visit departments. Fake engineering activity does not block automatic stories.' : 'Idle employees socialize; working employees keep their operational duties. Specialists follow fictional routines.'),
    controls, el('p', '', connection), p.error ? el('p', 'warn', p.error) : null,
    p.state === 'connected' && !p.selectedInstalled ? el('p', 'warn', 'The selected model is not installed locally. Select an installed model below. No cloud fallback is used.') : null,
    el('p', '', activity + ` Queue: ${p.queued}/4. Concurrency: ${p.concurrency}.`), d.error || p.metrics.error ? el('p', 'warn', d.error || p.metrics.error) : null,
    !can ? el('p', 'dim', 'This window can only watch. Open the factory with start to change settings.') : null];
  const agents = el('div', 'row');
  if (can) {
    agents.append(action(cfg.agents.gossip ? 'Turn Office Gossip off' : 'Turn Office Gossip on', 'life_settings', { settings: { agents: { gossip: !cfg.agents.gossip } } }));
    const generate = action('Start a conversation', 'life_generate', { agent: 'gossip' }, 'yes'); generate.disabled = !cfg.enabled || cfg.paused || !cfg.agents.gossip || d.busy; agents.append(generate);
  }
  body.push(section('Office Gossip', agents, el('p', 'dim', `Up to one automatic conversation every ${cfg.frequency} seconds; idle chat after ${cfg.idleFrequency} seconds of quiet. Real approval indicators always take priority over speech bubbles.`)));
  const specialists = el('div', 'cards');
  for (const agent of (d.agents || []).filter(a => a.id !== 'gossip')) {
    const card = el('article', '', el('h3', '', agent.name), el('p', 'dim', agent.label + `. Automatic cooldown: ${agent.cooldown / 60} min.`));
    if (can) {
      card.append(action(cfg.agents[agent.id] ? 'Disable' : 'Enable', 'life_settings', { settings: { agents: { [agent.id]: !cfg.agents[agent.id] } } }));
      let scenario;
      if (agent.scenarios) {
        scenario = el('select', '', ...agent.scenarios.map(value => Object.assign(el('option', '', value.replaceAll('_', ' ')), { value })));
        scenario.setAttribute('aria-label', agent.name + ' scenario'); keep.lifeScenarios ||= {}; scenario.value = keep.lifeScenarios[agent.id] || agent.scenarios[0]; scenario.onchange = () => { keep.lifeScenarios[agent.id] = scenario.value; }; card.append(scenario);
      }
      const run = button('Generate now', () => order('life_generate', { agent: agent.id, scenario: scenario?.value }), refresh); run.disabled = !cfg.enabled || cfg.paused || !cfg.agents[agent.id] || d.busy; card.append(run);
    }
    specialists.append(card);
  }
  body.push(section('Creative agents', specialists));
  const metric = p.metrics.last;
  body.push(section('Measured activity', el('p', '', `${p.metrics.completed} completed requests · ${p.metrics.failed} failed · ${p.metrics.cancelled} cancelled`),
    metric ? el('p', '', `Last request: ${(metric.ms / 1000).toFixed(1)} s, load ${(metric.loadMs / 1000).toFixed(1)} s, ${metric.promptTokens} input / ${metric.outputTokens} output tokens, ${metric.tokensPerSecond ?? 'unknown'} tokens/s.`) : el('p', 'dim', 'No inference measured in this server session.'),
    ...p.running.map(m => el('p', '', `${m.name}: Ollama reports ${mib(m.vramBytes)} VRAM, ${mib(m.bytes)} total model footprint, context ${m.contextSize ?? 'unknown'}, expiry ${m.expiresAt ? stamp(m.expiresAt) : 'unknown'}.`)),
    el('p', 'dim', `Factory server RAM: ${mib(p.resources.serverRssBytes)}. System RAM available: ${mib(p.resources.systemFreeBytes)} / ${mib(p.resources.systemTotalBytes)}. These are not measurements of Ollama process RAM. The 6 GB targets are not guaranteed. Memory status refreshes every 30 seconds.`)));
  keep.lifeForm ||= configuration(d, refresh, can);
  for (const input of keep.lifeForm.elements) input.disabled = !can;
  const formSlot = el('div'); formSlot.dataset.keep = 'lifeForm';
  const config = el('details', 'fold', el('summary', '', 'Local model and frequency settings'), formSlot); config.open = !!keep.lifeConfigOpen; config.ontoggle = () => { if (config.isConnected) keep.lifeConfigOpen = config.open; }; body.push(config);
  body.push(section('Employees', el('div', 'row', ...d.profiles.slice().sort((a, b) => b.lastSeen - a.lastSeen).slice(0, 40).map(p => button(p.name + ' · ' + p.department, () => goTo(p.floor, null, 'life:employee:' + p.id), refresh)))));
  if (d.culture) {
    const c = d.culture;
    body.push(section('Fictional factory culture', el('p', 'dim', 'Culture points, titles, satisfaction and awards are for the simulation. Competitions never schedule or block real work.'),
      el('div', 'cards', ...c.departments.map(dep => el('article', '', el('strong', '', dep.name), el('p', '', dep.points + ' culture points'), ...dep.awards.map(a => el('p', 'dim', '✦ ' + a))))),
      ...c.competitions.slice(-3).reverse().map(cup => el('p', '', `${cup.title} · ${cup.state === 'running' ? 'ends ' + stamp(cup.endsAt) : cup.winners.length ? 'pixel cup: ' + cup.winners.join(', ') : 'finished without a winner'}`)),
      ...c.monthAwards.slice(-3).reverse().map(a => el('p', '', a.period + ' · ' + a.name + ' · ' + a.award)),
      el('details', '', el('summary', '', `Fictional workplace events (${c.events.length})`), ...c.events.slice().reverse().map(e => el('p', 'dim', stamp(e.at) + ' · ' + e.title)))));
  }
  if (!keep.lifeFilter) {
    keep.lifeFilter = el('select', '', Object.assign(el('option', '', 'All stories and reports'), { value: '' }), ...(d.agents || []).map(a => Object.assign(el('option', '', a.name), { value: a.id })));
    keep.lifeFilter.setAttribute('aria-label', 'History filter'); keep.lifeFilter.onchange = refresh;
  }
  const filterSlot = el('div'); filterSlot.dataset.keep = 'lifeFilter'; body.push(filterSlot);
  const history = d.history.filter(h => !keep.lifeFilter.value || h.agent === keep.lifeFilter.value);
  body.push(section(`Stories and conversation history (${d.history.length}/${d.limits.history})`, ...(history.length ? history.slice().reverse().map(h => conversation(h, goTo)) : [el('p', 'dim', 'No stories yet. Enable a creative agent and generate, or wait for activity.')] )));
  if (can) body.push(button('Reset simulation history', async () => {
    if (confirm('Reset fictional history, relationships and culture XP? Personalities and settings stay. Real projects are unaffected.')) await order('life_reset');
  }, refresh, 'bad'));
  return ['Factory Life', body, signature];
}
// Only visible floor time advances dialogue. Reading the menu cannot consume the conversation.
export function lifeSpeech(s, S, dt) {
  const spoken = lifePlayback.step(s.key, dt, S.lifeVisible, id => id === 'manager:' + s.key ? s.boss.job?.status !== 'waiting' : canEmployeeSpeak(s.actors.get(id)?.a));
  if (!spoken) return;
  const { line } = spoken, actor = s.actors.get(line.employee), person = line.employee === 'manager:' + s.key ? s.boss : actor;
  if (!person) return;
  const subtitle = document.getElementById('life-caption'); subtitle.hidden = false;
  const words = 'Fiction · ' + line.name + ': ' + line.text; if (subtitle.textContent !== words) subtitle.textContent = words;
  const width = Math.min(245, V.W - 24), rows = []; let row = '';
  for (const word of line.text.split(/\s+/)) {
    const next = row ? row + ' ' + word : word;
    if (row && text(next, -9999, 0) > width - 18) { rows.push(row); row = word; } else row = next;
  }
  if (row) rows.push(row);
  const lines = rows.slice(0, 5), height = (lines.length + 1) * LINE() + 10, x = Math.max(width / 2 + 5, Math.min(V.W - width / 2 - 5, person.x)), y = Math.max(V.TOP + height + 5, person.y - 60);
  rect(x - width / 2 - 1, y - height - 1, width + 2, height + 2, '#7fe0d8'); rect(x - width / 2, y - height, width, height, '#241d26');
  text('Fiction · ' + line.name, x - width / 2 + 8, y - height + LINE() * .65, '#7fe0d8');
  lines.forEach((s, i) => text(s, x - width / 2 + 8, y - height + LINE() * (i + 1.65), '#fff1e0', { max: width - 16 }));
  rect(Math.max(x - width / 2, Math.min(x + width / 2 - 3, person.x)), y + 1, 3, 5, '#7fe0d8');
}
export function lifeRadio(S) {
  const h = S.world?.life?.agents?.radio && S.world?.life?.latest?.findLast(h => h.agent === 'radio');
  if (h) plate('Fictional Pixel FM · ' + h.headline, V.W / 2, V.H - 16, '#7fe0d8', false, V.W - 30);
}
export function lifeVisitors(s, S, things, t) {
  if (!S.world?.life?.enabled) return;
  for (const k of s.lifeVisitors?.values() || []) {
    const report = S.world.life.latest?.findLast(h => h.agent === k.id && h.floor === s.key);
    const { x, y } = k, pose = k.moving && !still.matches ? (k.dir === 'n' ? 'walking_back_' : 'walking_') + Math.floor(t * 9) % 8 : 'standing';
    things.push([y, () => {
      putPerson({ id: 'life:' + k.id, shirt: k.shirt, tie: '#e6c77a' }, pose, x, y, k.dir === 'w');
      if (['paper', 'clipboard'].includes(k.prop)) { rect(x + 5, y - 24, 9, 12, '#251f2b'); rect(x + 6, y - 23, 7, 9, '#e8d9ba'); for (let j = 0; j < 3; j++) rect(x + 7, y - 21 + j * 2, 4, 1, '#71695c'); }
      if (k.prop === 'headphones') { rect(x - 9, y - 39, 18, 2, '#17151f'); rect(x - 10, y - 38, 3, 10, '#7fe0d8'); rect(x + 7, y - 38, 3, 10, '#7fe0d8'); }
      if (k.prop === 'flag') { rect(x + 10, y - 36, 1, 23, '#e7d2ab'); rect(x + 11, y - 36, 10, 7, '#c997e8'); }
    }]);
    S.after.push(() => { plate('Fiction · ' + k.short, x, y + 10, '#7fe0d8', false, 130); if (!k.moving && k.stage === 'visiting') plate(report?.headline || (k.prop === 'heart' ? '♥ How is everyone?' : k.activity), x, y - 56, '#e7d3a6', false, 175); });
    S.hits.push({ x: x - 15, y: y - 47, w: 32, h: 62, lifeVisitor: k.short, ceo: 'life' });
  }
  for (const k of s.actors.values()) if (k.lifeAction && !k.moving && k.at === 'lounge') S.after.push(() => {
    plate('Fiction · ' + k.lifeAction.action, k.x, k.y - 62, '#7fe0d8', false, 125);
    if (!still.matches && Math.floor(t * 2 + k.spot) % 3) text(k.lifeAction.action === 'Catching up' ? '···' : '☕', k.x, k.y - 48, '#f2d5a5', { align: 'center', px: 14 });
  });
}
export function lifeOverview(key, x, y, width, S, t) {
  if (!S.world?.life?.enabled) return;
  const visitors = specialistPlans(S.world, key, t);
  if (!visitors.length && key === '#ceo') return;
  visitors.slice(0, 2).forEach((v, i) => { const X = x + width - 25 - i * 27 + (still.matches ? 0 : Math.sin(t * .6 + i) * 18); putPerson({ id: 'life:' + v.id, shirt: v.shirt }, still.matches ? 'standing' : 'walking_' + Math.floor(t * 7) % 8, X, y + 76); });
  text('Life · ' + (visitors[0]?.short || 'Office chatter'), x + 3, y + 9, '#7fe0d8', { px: 11, max: width - 8 });
}
export function watchLife(world, goTo) {
  const h = world?.life?.latest?.findLast(h => h.lines?.length && world.projects.some(p => p.key === h.floor));
  const floor = h?.floor || world?.projects.slice().sort((a, b) => b.agents.length - a.agents.length)[0]?.key;
  if (h) lifePlayback.replay(h);
  goTo(floor || '#ceo');
}
