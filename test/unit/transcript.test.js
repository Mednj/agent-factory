// Compatibility tests for Claude Code's internal formats (transcript.js). Every fixture in test/fixtures is one
// Claude Code version's lines; when a new version changes the format, add its lines there and make these pass.
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const T = require('../../transcript');
const lines = f => fs.readFileSync(path.join(__dirname, '..', 'fixtures', f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));

test('every tested version has a session fixture', () => {
  const have = fs.readdirSync(path.join(__dirname, '..', 'fixtures')).map(f => /^claude-(\d+\.\d+)\.jsonl$/.exec(f)?.[1]).filter(Boolean);
  for (const v of T.TESTED) assert.ok(have.includes(v), `test/fixtures/claude-${v}.jsonl is missing`);
});

test('session lines of 2.1 read into the stable shape', () => {
  T.reset(); const l = lines('claude-2.1.jsonl').map(T.adapt);
  const users = l.filter(e => e?.type === 'user'), said = l.filter(e => e?.type === 'assistant');
  assert.strictEqual(users[0].cwd, '/work/shop'); assert.strictEqual(users[0].branch, 'main');
  assert.deepStrictEqual(users[0].message.blocks, [{ type: 'text', text: 'Fix the login page' }]); // a string becomes one text block
  assert.strictEqual(users[0].ts, Date.parse('2026-12-30T10:00:00.000Z'));
  assert.ok(users[1].meta);
  assert.deepStrictEqual(said[0].message.blocks, [{ type: 'text', text: 'Let me look at the form.' }]); // thinking is left out
  assert.strictEqual(said[0].message.stop, ''); assert.strictEqual(said[0].message.output, 40); assert.strictEqual(said[0].message.id, 'msg_1');
  assert.deepStrictEqual(said[1].message.blocks[0], { type: 'tool_use', id: 'toolu_1', name: 'Read', input: { file_path: '/work/shop/login.js' } });
  assert.deepStrictEqual(users[2].message.blocks[0], { type: 'tool_result', tool_use_id: 'toolu_1', content: 'export function login() {}', is_error: false });
  assert.strictEqual(said[2].message.stop, 'end_turn');
  assert.ok(l.find(e => e?.type === 'system').turnEnd);
  assert.ok(said[3].apiError, 'a synthetic message is an API error (usage limit)');
  assert.strictEqual(l.find(e => e?.type === 'custom-title').customTitle, 'Fix the login page');
  assert.strictEqual(l.find(e => e?.type === 'ai-title').aiTitle, 'Login page fix');
  const d = T.drift(); assert.strictEqual(d.newest, '2.1.358'); assert.strictEqual(d.untested, false); assert.strictEqual(d.bad, 0); assert.strictEqual(d.warn, false);
});

test('a changed or newer format is counted, not hidden', () => {
  T.reset();
  assert.strictEqual(T.adapt({ type: 'assistant', version: '2.1.400', content: 'moved out of message' }), null);
  assert.strictEqual(T.adapt('not an object'), null);
  const e = T.adapt({ type: 'assistant', version: '3.0.1', message: { content: [{ type: 'tool_use' /* no id, no name */ }, { type: 'text', text: 7 }] } });
  assert.deepStrictEqual(e.message.blocks, [{ type: 'text', text: '' }]); // bad values never reach the factory as non-strings
  const d = T.drift(); assert.strictEqual(d.newest, '3.0.1'); assert.ok(d.untested); assert.ok(d.warn); assert.strictEqual(d.bad, 3);
});

test('stream-json lines of 2.1 read into what the runner needs', () => {
  const l = lines('stream-2.1.jsonl').map(T.stream);
  assert.deepStrictEqual(l[0], { kind: 'init', commands: ['review', 'init'] });
  assert.strictEqual(l[1].kind, 'limit'); assert.strictEqual(l[2], null);
  assert.deepStrictEqual(l[3], { kind: 'result', text: 'All done.', error: false });
  assert.deepStrictEqual(T.stream({ type: 'result', is_error: true, result: null }), { kind: 'result', text: '', error: true });
});
