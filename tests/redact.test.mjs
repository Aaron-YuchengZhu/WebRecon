import test from 'node:test';
import assert from 'node:assert/strict';

import {
  maskQuery,
  redactHeaders,
  redactText,
  isDangerousLabel,
} from '../src/core/redact.mjs';

test('maskQuery masks sensitive keys but keeps their names', () => {
  assert.equal(
    maskQuery('https://example.test/api/users?token=abc123'),
    'https://example.test/api/users?token=***',
  );
  assert.equal(
    maskQuery('https://example.test/api/items?page=2&pageSize=10'),
    'https://example.test/api/items?page=2&pageSize=10',
  );
});

test('maskQuery keeps the fragment and masks very long values', () => {
  const long = 'x'.repeat(65);
  assert.equal(
    maskQuery(`https://example.test/a?q=${long}#section`),
    'https://example.test/a?q=***#section',
  );
});

test('maskQuery passes through strings without a query or non-strings', () => {
  assert.equal(maskQuery('https://example.test/a/b'), 'https://example.test/a/b');
  assert.equal(maskQuery(undefined), '');
});

test('redactHeaders hides sensitive headers and truncates long values', () => {
  const out = redactHeaders({
    Authorization: 'Bearer secret-value',
    Cookie: 'sid=abcdef',
    'Content-Type': 'application/json',
    'X-Custom': 'y'.repeat(200),
  });

  assert.equal(out.Authorization, '***');
  assert.equal(out.Cookie, '***');
  assert.equal(out['Content-Type'], 'application/json');
  assert.equal(out['X-Custom'].length, 120);
  assert.ok(out['X-Custom'].endsWith('...'));
});

test('redactText removes bearer tokens, JWTs, long hex and inline secrets', () => {
  assert.equal(redactText('Authorization: Bearer abcdefghijkl'), 'Authorization: Bearer ***');

  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefgh';
  assert.ok(redactText(`token ${jwt}`).includes('***JWT***'));

  assert.equal(redactText('hash 0123456789abcdef0123456789abcdef'), 'hash ***HEX***');
  assert.equal(redactText('password: hunter2'), 'password=***');
});

test('isDangerousLabel flags write verbs in English', () => {
  assert.equal(isDangerousLabel('Delete'), true);
  assert.equal(isDangerousLabel('Add item'), true);
  assert.equal(isDangerousLabel('Export'), true);
  assert.equal(isDangerousLabel('Submit'), true);
  assert.equal(isDangerousLabel('Search'), false);
  assert.equal(isDangerousLabel('View'), false);
});

test('isDangerousLabel flags write verbs in Chinese', () => {
  assert.equal(isDangerousLabel('删除'), true);
  assert.equal(isDangerousLabel('新增'), true);
  assert.equal(isDangerousLabel('导出'), true);
  assert.equal(isDangerousLabel('提交'), true);
  assert.equal(isDangerousLabel('搜索'), false);
  assert.equal(isDangerousLabel('查看'), false);
});
