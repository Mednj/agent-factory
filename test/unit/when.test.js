// The project card says when someone last worked on the floor: "Last active 2 days ago".
'use strict';
const test = require('node:test'), assert = require('node:assert'), path = require('path'), { pathToFileURL } = require('url');
test('last active, in words', async () => {
  const { lastActive } = await import(pathToFileURL(path.join(__dirname, '../../public/when.js')).href);
  const now = Date.UTC(2026, 11, 31, 12), M = 6e4, H = 60 * M, D = 24 * H, at = (ago, ...more) => lastActive(now - ago, ...more, { now });
  assert.equal(at(20e3), 'Last active just now');
  assert.equal(at(M), 'Last active 1 minute ago');
  assert.equal(at(45 * M), 'Last active 45 minutes ago');
  assert.equal(at(3 * H), 'Last active 3 hours ago');
  assert.equal(at(30 * H), 'Last active yesterday');
  assert.equal(at(2 * D), 'Last active 2 days ago');
  assert.equal(at(20 * D), 'Last active 2 weeks ago');
  assert.equal(at(90 * D), 'Last active 3 months ago');
  assert.equal(at(800 * D), 'Last active 2 years ago');
  assert.equal(at(5 * D, now - 2 * D, undefined, 0), 'Last active 2 days ago', 'the newest of several times wins; missing ones are skipped');
  assert.equal(at(-5 * M), 'Last active just now', 'a clock a little ahead is not "in the future"');
  assert.equal(lastActive(0, undefined, null, { now }), '', 'a floor where nobody ever worked says nothing');
});
