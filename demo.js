// Fake sessions, written in the same format Claude Code uses, so the demo runs the real code path.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
exports.start = (port, dataHome) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-factory-demo-'));
  process.on('exit', () => { try { fs.rmSync(root, { recursive: true, force: true }); } catch { } });
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(0));
  let uid = 0;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function agent(project, title, prompt, { parent, ago = 0, as } = {}) {
    const id = as || (parent ? 'agent-' + (++uid) : `demo-${++uid}`), cwd = path.join(os.homedir(), 'demo-projects', project);
    const dir = parent ? path.join(root, 'projects', project, parent, 'subagents') : path.join(root, 'projects', project);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, id + '.jsonl');
    if (parent) fs.writeFileSync(path.join(dir, id + '.meta.json'), JSON.stringify({ agentType: 'Explore', description: title }));
    const put = o => { fs.appendFileSync(file, JSON.stringify({ timestamp: new Date(Date.now() - ago).toISOString(), cwd, gitBranch: 'main', sessionId: id, ...o }) + '\n'); if (ago) { const t = (Date.now() - ago) / 1000; fs.utimesSync(file, t, t); } };
    if (!parent) put({ type: 'ai-title', aiTitle: title });
    const msg = (content, stop) => put({ type: 'assistant', message: { id: 'm' + (++uid), model: 'claude-opus-5-6', role: 'assistant', content: [content], stop_reason: stop, usage: { output_tokens: 80 + Math.floor(Math.random() * 500) } } });
    const a = {
      id, project,
      user: t => put({ type: 'user', message: { role: 'user', content: t } }),
      say: (t, end) => msg({ type: 'text', text: t }, end ? 'end_turn' : 'tool_use'),
      tool: (name, input) => { const t = 't' + (++uid); msg({ type: 'tool_use', id: t, name, input }, 'tool_use'); return t; },
      result: (t, text, bad) => put({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: t, content: text, is_error: !!bad }] } }),
      cwd,
    };
    a.user(prompt); return a;
  }
  const home = dataHome ? path.resolve(dataHome) : path.join(root, 'factory'); fs.mkdirSync(path.join(home, 'approvals'), { recursive: true }); fs.mkdirSync(path.join(home, 'checkins'), { recursive: true });
  // sample boards, reviews, trophies and themes, so every part of the demo has something in it
  const keyOf = p => { const d = path.join(os.homedir(), 'demo-projects', p); return Buffer.from(process.platform === 'win32' ? d.toLowerCase() : d).toString('base64url'); }, [shop, api, data, photo] = ['web-shop', 'api-gateway', 'data-pipeline', 'photo-sorter'].map(keyOf), T = Date.now(), H = 36e5, keep = (n, o) => fs.writeFileSync(path.join(home, n + '.json'), JSON.stringify(o));
  const task = (id, floor, status, text, o) => ({ id, floor, status, text, mode: 'acceptEdits', at: T, ...o });
  // numbers, types, priorities, one task waiting for another, history and a week of finished work, so the workload tiles have something to show
  const log = (...l) => l.map(([what, h, text]) => ({ at: T - h * H, what, ...(text ? { text } : {}) })), past = [[30, 0.6], [52, 1.1], [75, 0.4], [100, 2.2], [124, 0.9]].map(([h, w], i) => task('d' + i, shop, 'done', ['Fix the price rounding', 'Add a sitemap', 'Translate the checkout', 'Lazy-load product images', 'Remove the old coupon code'][i], { n: i + 1, goal: ['Checkout', '', 'Checkout', 'Faster pages', ''][i], kind: ['bug', 'feature', 'feature', 'chore', 'chore'][i], started: T - h * H - w * H, ended: T - h * H, delivered: T - h * H, work: w * H, closed: T - h * H + H, rounds: i === 2 ? 1 : 0 }));
  keep('board', { auto: { [api]: true }, seq: { [shop]: 12, [api]: 1 }, tasks: [...past, task('t1', shop, 'todo', 'Show a message when the cart is empty', { n: 8, kind: 'feature', prio: 'high', goal: 'Checkout', done: '- An empty cart says so and links to the shop\n- The checkout button is hidden', log: log(['created', 20]) }), task('t2', shop, 'todo', 'Compress the product photos', { n: 9, kind: 'chore', prio: 'low', goal: 'Faster pages', log: log(['created', 18]) }), task('t3', shop, 'todo', 'Add a page for returns', { n: 10, kind: 'feature', after: 't4', log: log(['created', 6]) }), task('t8', shop, 'todo', 'The cart total is wrong after removing an item', { n: 12, kind: 'bug', prio: 'urgent', goal: 'Checkout', done: '- Removing an item updates the total at once\n- A test covers it', log: log(['created', 0.5]) }), task('t4', shop, 'doing', 'Add paging to orders', { n: 11, kind: 'feature', agent: 'demo-3', started: T - 0.3 * H, log: log(['created', 8], ['started', 0.3]) }), task('t5', shop, 'check', 'Make the search ignore accents', { n: 7, kind: 'bug', prio: 'high', done: '- café and cafe find the same products\n- Existing search tests still pass', started: T - 2 * H, ended: T - H, delivered: T - H, work: H, log: log(['created', 26], ['started', 2], ['to check', 1]), agent: 'demo-9', result:'Search now treats **café** and **cafe** the same.\n\n- Changed `src/search.js`\n- Added 3 tests, all green\n\nPlease check a search with *Ü*.' }), task('t6', api, 'todo', 'Log slow requests', { n: 1 }), task('t7', shop, 'done', 'Fix the footer links', { n: 6, kind: 'bug', started: T - 10 * H, ended: T - 9 * H, delivered: T - 9 * H, work: H, closed: T - 9 * H })] });
  const demo = [{ f: 'src/search.js', s: 'M', add: 3, del: 1, text: "@@ -8,5 +8,7 @@ export function find(list, q) {\n   const words = q.trim();\n-  return list.filter(p => p.name.includes(words));\n+  const clean = s => s.normalize('NFD').replace(/\\p{M}/gu, '').toLowerCase();\n+  const w = clean(words);\n+  return list.filter(p => clean(p.name).includes(w));\n }" }, { f: 'test/search.test.js', s: 'A', add: 3, del: 0, text: "@@ -0,0 +1,3 @@\n+test('ignores accents', () => {\n+  expect(find(items, 'cafe')).toHaveLength(1);\n+});" }];
  keep('reviews', [{ id: 'r1', floor: shop, agent: 'demo-9', title: 'Make the search ignore accents', status: 'open', done: T - H, files: demo, demo }, { id: 'r2', floor: shop, agent: 'demo-8', title: 'Fix the footer links', status: 'kept', done: T - 9 * H, files: demo.slice(0, 1), demo: demo.slice(0, 1), committed: 'Fix the footer links' }]);
  keep('xp', { floors: { [shop]: { xp: 720 }, [api]: { xp: 210 }, [data]: { xp: 95 } }, coins: 340, counts: { turns: 34, tasks: 6, rounds: 7, nights: 1, party: 1, reviews: 3, level: 5, crowd: 2, bought: 4 }, trophies: { first: T - 96 * H, ten: T - 60 * H, board: T - 30 * H, boost: T - 28 * H, night: T - 5 * H, level5: T - 2 * H, party: T - 50 * H }, things: { [shop]: ['lights', 'pingpong', 'pizza', 'robot', 'duck'], [api]: ['arcade', 'disco'], [data]: ['jungle', 'poster'] } });
  // two goals the manager took on: one finished with a helper's hand, one running
  const goal = (id, floor, text, o) => ({ id, floor, text, files: [], state: 'doing', at: T - H, agent: '', started: T - H, ended: 0, why: '', said: '', back: 0, tries: 0, helpers: [], tokens: 0, ...o });
  keep('goals', { [api]: [goal('g1', api, 'Give every client its own request limit, and tell them clearly when they reach it', { agent: 'demo-goal', started: T - 6e5 })], [shop]: [goal('g2', shop, 'Customers with many orders should find an old order quickly', { state: 'ready', ended: T - 0.4 * H, tokens: 31400, said: 'Customers can now search their orders by product name or date, and the page opens faster because it shows 50 orders at a time.\n\nI tested it with the whole test suite and with an account that has 3,000 orders. Nothing is missing.', helpers: [{ id: 'h1', task: 'Measure which part of the orders page is slow', status: 'done', doing: '', result: 'The page loads **all** orders at once. With 3,000 orders that takes 4.1 seconds. Loading 50 takes 0.2 seconds.', tokens: 5200, at: T - 0.9 * H }] })] });
  fs.mkdirSync(path.join(home, 'talks'), { recursive: true }); fs.writeFileSync(path.join(home, 'talks', shop + '.json'), JSON.stringify([{ me: true, at: T - 1.6 * H, text: 'How is the shop doing?' }, { at: T - 1.59 * H, text: 'The shop is live and works. Three people are working on it right now: the orders page, the cart total and the notes for version 2.4.\n\nThe most useful next step is making old orders easier to find.', do: [] }, { me: true, at: T - 1.5 * H, text: 'Yes, customers with many orders should find an old order quickly' }, { at: T - 1.49 * H, text: 'I start on it now. You get the result here.', do: [] }]));
  keep('themes', { [api]: 'neon', [data]: 'forest', [photo]: 'space' });
  keep('nights', [{ id: 'n1', from: T - 9 * H, to: T - 2 * H, why: 'All the work was finished.', tokens: 48200, boosts: [{ floor: api, name: 'api-gateway', rounds: 6, why: 'The goal is reached.', agent: 'demo-7' }], done: [{ floor: shop, name: 'web-shop', text: 'Make the search ignore accents', result: 'Search now treats **café** and **cafe** the same. All tests pass.', agent: 'demo-9' }], failed: [], left: 3, reviews: [{ id: 'r1', floor: shop, name: 'web-shop', title: 'Make the search ignore accents', files: 2, add: 6, del: 1 }] }]);
  const chat = (id, o) => fs.appendFileSync(path.join(home, 'checkins', id + '.jsonl'), JSON.stringify({ at: Date.now(), ...o }) + '\n');
  const ask = body => new Promise(r => { const q = require('http').request({ host: '127.0.0.1', port, path: '/hook', method: 'POST', headers: { 'X-Factory-Hook': '1' } }, res => { let s = ''; res.on('data', d => s += d).on('end', () => { try { r(JSON.parse(s).behavior === 'allow'); } catch { r(false); } }); }); q.on('error', () => r(false)); q.end(JSON.stringify(body)); });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const files = ['src/main.js', 'src/api/orders.js', 'src/ui/Cart.jsx', 'test/orders.test.js', 'README.md', 'src/lib/cache.js'];
  const steps = a => [
    ['Read', { file_path: path.join(a.cwd, pick(files)) }, '120 lines'],
    ['Grep', { pattern: 'retry|timeout' }, '6 matches'],
    ['Edit', { file_path: path.join(a.cwd, pick(files)), old_string: 'const limit = 10;\nreturn fetchAll(limit);', new_string: 'const limit = options.limit ?? 50;\nreturn fetchPaged(limit);' }, 'File updated'],
    ['Bash', { command: 'npm test -- --watch=false', description: 'Run the test suite' }, 'PASS  test/orders.test.js\nTests: 42 passed, 42 total'],
    ['WebSearch', { query: 'postgres index for range queries' }, '8 results'],
    ['Write', { file_path: path.join(a.cwd, pick(files)), content: 'export function paged(limit) {\n  return query({ limit });\n}' }, 'File created'],
  ];
  async function work(a, rounds, tasks) {
    const todo = tasks?.map(t => ({ content: t, status: 'pending' }));
    for (let i = 0; i < rounds; i++) {
      if (todo && i % 3 === 0) { const k = Math.floor(i / 3) % (todo.length + 1); todo.forEach((t, j) => t.status = j < k ? 'completed' : j === k ? 'in_progress' : 'pending'); a.result(a.tool('TodoWrite', { todos: todo }), 'ok'); }
      const [n, inp, out] = pick(steps(a));
      if (Math.random() < .35) a.say(pick(['The limit is hard-coded here, so I will make it an option.', 'Tests pass. Next I am checking the edge cases.', 'Found it: the cache key ignores the page number.']));
      const t = a.tool(n, inp); await wait(1500 + Math.random() * 4500);
      a.result(t, out); await wait(600 + Math.random() * 2500);
    }
  }
  (async () => {
    const old = agent('photo-sorter', 'Group photos by trip', 'Group my photos by trip', { ago: 20 * 60e3 }); old.say('Done. Photos are grouped into 14 trips.', true);
    const a = agent('web-shop', 'Add paging to orders', 'The orders page is slow. Add paging and keep the tests green.');
    const b = agent('web-shop', 'Fix cart rounding bug', 'Totals are off by one cent sometimes, find out why.');
    const c = agent('api-gateway', 'Rate limit per client', 'Add a rate limit per client key.');
    const d = agent('web-shop', 'Write release notes', 'Write the release notes for 2.4'); d.result(d.tool('Read', { file_path: path.join(d.cwd, 'CHANGELOG.md') }), '80 lines'); d.result(d.tool('Bash', { command: 'git log --oneline v2.3..HEAD', description: 'List the changes since 2.3' }), '14 commits'); d.result(d.tool('Write', { file_path: path.join(d.cwd, 'CHANGELOG.md'), content: '## 2.4' }), 'ok');
    d.say('## Release notes for 2.4\n\nI wrote the notes in `CHANGELOG.md`. They cover **14 commits** since 2.3.\n\n### What customers will notice\n\n1. **Orders load faster.** The page now shows 50 orders at a time.\n2. **Correct totals.** The cart no longer loses a cent when rounding.\n   - Affected carts with 3 or more items\n   - Covered by a new test\n3. **New filters** for size and colour.\n\n| Area | Change | Risk |\n|---|---|---|\n| Orders | Paging | Low |\n| Cart | Rounding fix | Low |\n| Search | Two filters | Medium |\n\n```js\nconst page = await orders.list({ limit: 50 });\n```\n\n> Check the date at the top before you publish.\n\nFull list: https://example.com/web-shop/compare', true);
    const e = agent('data-pipeline', 'Pick a storage format', 'Which format should the daily export use?');
    e.tool('AskUserQuestion', { questions: [{ question: 'Should the daily export be Parquet or CSV?', options: [{ label: 'Parquet' }, { label: 'CSV' }] }] });
    work(a, 1e6, ['Find the slow query', 'Add paging to the API', 'Update the orders page', 'Run the tests']); work(b, 1e6); work(c, 1e6, ['Read the middleware', 'Add the counter', 'Test the limit']);
    chat('c0ffee01', { project: 'data-pipeline', task: 'Plan the dashboard', status: 'working', doing: 'Comparing two chart layouts', steps: [{ text: 'Compare layouts', status: 'in_progress' }, { text: 'Build the page', status: 'pending' }] });
    const m = agent('api-gateway', 'Give every client its own request limit', 'Give every client its own request limit, and tell them clearly when they reach it', { as: 'demo-goal' });
    (async () => { // the manager on a goal: reads, writes, tests, now and then with a helper
      const file = f => path.join(m.cwd, f), do_ = async (n, i, out, ms) => { const t = m.tool(n, i); await wait(ms); m.result(t, out); await wait(1500); };
      for (let i = 0; ; i++) {
        await do_('Read', { file_path: file('src/limits.js') }, '80 lines', 7000); await do_('Grep', { pattern: 'clientKey' }, '9 matches', 5000);
        if (i % 2) { const t = m.tool('Agent', { description: 'Check how clients show errors' }), h = agent('api-gateway', 'Check how clients show errors', 'Find out what clients do with a 429 answer.', { parent: m.id }); await work(h, 3); h.say('Two of three clients show the text we send. The third one only shows the number.', true); m.result(t, 'Report received'); }
        await do_('Edit', { file_path: file('src/limits.js'), old_string: 'const limit = 100;', new_string: 'const limit = client.limit ?? 100;' }, 'File updated', 9000); await do_('Write', { file_path: file('test/limits.test.js'), content: "test('each client has its own limit', () => {});" }, 'File created', 8000);
        await do_('Bash', { command: 'npm test', description: 'Run the tests' }, 'Tests: 31 passed, 31 total', 14000); m.say('The tests pass. I look for cases I missed.');
      }
    })();
    const f = agent('web-shop', 'Publish version 2.4', 'Publish the new version.');
    (async () => { for (; ;) { await wait(5000); const t = f.tool('Bash', { command: 'npm publish', description: 'Publish the package' }); const ok = await ask({ session_id: f.id, tool_name: 'Bash', tool_input: { command: 'npm publish', description: 'Publish the package' } });
      ok ? f.result(t, 'published 2.4.0') : f.result(t, 'The user refused this step.', true); f.say(ok ? 'Published. I will prepare the next one.' : 'Understood, I will not publish.'); await work(f, 3); } })();
    for (; ;) {
      await wait(9000); const p = pick([a, c]), t = p.tool('Agent', { description: 'Look for similar code' });
      const h = agent(p.project, pick(['Look for similar code', 'Check the docs', 'Review the tests']), 'Look around and report back.', { parent: p.id });
      await work(h, 5); h.say('Report: three similar places, all safe to change.', true); p.result(t, 'Report received'); await wait(25000);
    }
  })();
  return root;
};

// what the branch tree shows in the demo
const now = Date.now(), H = 36e5, b = (name, title, n, at, o) => ({ id: 'd-' + name, name, title, n, at: now - at * H, conflict: '', main: false, mixed: false, away: false, pushed: false, old: false, ask: true, ignored: false, ...o }), m = (id, title, at, from, live) => ({ id, title, at: now - at * H, from: from || '', merge: !!from, live, pr: 0 });
const CODE = { git: true, main: 'main', remote: true, github: '', fetched: now, offline: '', live: { known: true, state: 'success' }, spaces: [], merged: [] };
const SHIPS = {
  'web-shop': { ...CODE, ask: 3, dirty: [{ id: 'd-f', branch: 'feature/paging', n: 2, files: ['src/api/orders.js', 'test/orders.test.js'], ask: true, folder: '' }], branches: [b('feature/paging', 'Add paging to the orders API', 3, 1, { fork: 1 }), b('feature/accents', 'Search ignores accents', 2, 5, { fork: 2, pushed: true })], tree: [m('9c1e2aa', "Merge branch 'fix/cart-total'", 1, 'fix/cart-total', false), m('77b0d31', 'Update the shipping prices', 8, '', true), m('5fa9c04', "Merge branch 'feature/footer'", 30, 'feature/footer', true), m('1d2e880', 'Add the product page', 60, '', true)], merged: ['fix/cart-total'] },
  'api-gateway': { ...CODE, ask: 0, dirty: [], branches: [], tree: [m('e01b7c2', "Merge branch 'feature/keys'", 20, 'feature/keys', true), m('b7711f0', 'First version', 90, '', true)] },
};
exports.code = name => SHIPS[name] || null;
// the next version in the demo
exports.next = name => name === 'web-shop' ? { on: true, state: 'ready', text: 'Everything together passed its tests. Ready to deploy.', tree: 'demo', n: 2, tests: true, log: '', agent: '', cmd: '', ran: 'npm test', url: '', pieces: [{ id: 'a', agent: '', title: 'Customers with many orders should find an old order quickly', said: 'Customers can now search their orders by product name or date, and the page opens faster.', at: now, state: 'in', why: '' }, { id: 'b', agent: 'demo-2', title: 'Search ignores accents', said: 'Typing “cafe” now also finds “café”.', at: now, state: 'in', why: '' }], deploys: [{ id: 'd', at: now - 26 * H, state: 'live', text: 'Live in production, and the app answers.', url: '', items: [{ title: 'Correct cart totals', agent: '' }], tested: true, undone: false, back: false, can: true }] } : { on: true, state: 'empty', text: 'Nothing new is waiting to go out.', tree: '', n: 0, tests: false, log: '', agent: '', cmd: '', ran: '', url: '', pieces: [], deploys: [] };
