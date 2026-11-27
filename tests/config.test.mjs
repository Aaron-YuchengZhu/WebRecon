import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { loadConfig, isOriginAllowed, DEFAULTS } from '../src/core/config.mjs';

test('loadConfig returns defaults when no arguments are given', () => {
  const cfg = loadConfig([]);
  assert.equal(cfg.port, DEFAULTS.port);
  assert.equal(cfg.maxPages, DEFAULTS.maxPages);
  assert.equal(cfg.readOnly, true);
  assert.equal(cfg.host, '127.0.0.1');
  assert.equal(cfg.allowOrigin, '');
  assert.equal(cfg.out, path.resolve('./out'));
});

test('loadConfig accepts kebab-case numeric flags', () => {
  const cfg = loadConfig(['--max-pages', '5', '--max-runtime-ms', '60000']);
  assert.equal(cfg.maxPages, 5);
  assert.equal(cfg.maxRuntimeMs, 60000);
});

test('loadConfig accepts camelCase numeric flags', () => {
  const cfg = loadConfig(['--port', '9333', '--maxPages', '7', '--retries', '2']);
  assert.equal(cfg.port, 9333);
  assert.equal(typeof cfg.port, 'number');
  assert.equal(cfg.maxPages, 7);
  assert.equal(cfg.retries, 2);
});

test('loadConfig converts boolean flags and treats bare flags as true', () => {
  assert.equal(loadConfig(['--readOnly', 'false']).readOnly, false);
  assert.equal(loadConfig(['--readOnly', 'true']).readOnly, true);
  assert.equal(loadConfig(['--saveBodies']).saveBodies, true);
  assert.equal(loadConfig(['--screenshot']).screenshot, true);
  assert.equal(loadConfig([]).screenshot, false);
});

test('loadConfig reads host, out and allow-origin', () => {
  const cfg = loadConfig(['--host', 'localhost', '--out', './tmp/run', '--allow-origin', 'http://127.0.0.1:8080']);
  assert.equal(cfg.host, 'localhost');
  assert.equal(cfg.out, path.resolve('./tmp/run'));
  assert.equal(cfg.allowOrigin, 'http://127.0.0.1:8080');
});

test('isOriginAllowed accepts the same origin', () => {
  assert.equal(isOriginAllowed('http://127.0.0.1:8080/#/users', 'http://127.0.0.1:8080'), true);
  assert.equal(isOriginAllowed('http://localhost:3000/app', 'http://localhost:3000/other'), true);
});

test('isOriginAllowed rejects a different origin', () => {
  assert.equal(isOriginAllowed('http://127.0.0.1:9090/', 'http://127.0.0.1:8080'), false);
  assert.equal(isOriginAllowed('https://evil.test/', 'http://127.0.0.1:8080'), false);
});

test('isOriginAllowed rejects malformed URLs and an empty allow list', () => {
  assert.equal(isOriginAllowed('not a url', 'http://127.0.0.1:8080'), false);
  assert.equal(isOriginAllowed('http://127.0.0.1:8080/', ''), false);
  assert.equal(isOriginAllowed('http://127.0.0.1:8080/', 'also-not-a-url'), false);
});
