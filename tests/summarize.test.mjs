import test from 'node:test';
import assert from 'node:assert/strict';

import { summarizePage } from '../src/inspector/summarize.mjs';

test('summarizePage computes counts from raw probe data', () => {
  const summary = summarizePage({
    url: 'http://127.0.0.1:8080/#/users',
    title: 'Users',
    route: { path: '#/users' },
    tables: [
      { headers: ['ID', 'Name', 'Status', '操作'] },
      { headers: ['Name', 'Email', '操作列'] },
    ],
    fields: [{ label: 'Search', tag: 'input', type: 'search' }],
    buttons: [{ text: 'Search' }, { text: '查看' }],
    links: [{ text: 'Detail', href: '#/detail' }],
    dialogs: [{ title: 'Login', visible: false, fieldCount: 2 }],
    tabs: ['All', 'Active'],
  });

  assert.deepEqual(summary.counts, {
    tables: 2,
    columns: 4, // ID, Name, Status, Email — action headers such as "操作"/"操作列" are dropped
    fields: 1,
    buttons: 2,
    riskyButtons: 0,
    links: 1,
    dialogs: 1,
    tabs: 2,
  });
  assert.equal(summary.risk.class, 'A');
  assert.deepEqual(summary.risk.reasons, []);
});

test('summarizePage marks dangerous buttons and keeps their flags', () => {
  const summary = summarizePage({
    tables: [],
    buttons: [{ text: '新增' }, { text: 'Search' }, { text: 'Delete' }],
  });

  assert.equal(summary.counts.buttons, 3);
  assert.equal(summary.counts.riskyButtons, 2);
  assert.equal(summary.buttons[0].risky, true);
  assert.equal(summary.buttons[1].risky, false);
  assert.equal(summary.risk.class, 'B');
  assert.equal(summary.risk.reasons.length, 2);
});

test('summarizePage classifies zero risky buttons as A', () => {
  const summary = summarizePage({
    buttons: [{ text: 'Dashboard' }, { text: 'Search' }, { text: '查看' }],
  });
  assert.equal(summary.counts.riskyButtons, 0);
  assert.equal(summary.risk.class, 'A');
});

test('summarizePage classifies one to three risky buttons as B', () => {
  const summary = summarizePage({
    buttons: [{ text: 'Delete' }, { text: 'Submit' }, { text: 'Export' }],
  });
  assert.equal(summary.counts.riskyButtons, 3);
  assert.equal(summary.risk.class, 'B');
});

test('summarizePage classifies more than three risky buttons as C', () => {
  const summary = summarizePage({
    buttons: [{ text: 'Delete' }, { text: '新增' }, { text: '提交' }, { text: 'Export' }],
  });
  assert.equal(summary.counts.riskyButtons, 4);
  assert.equal(summary.risk.class, 'C');
  assert.equal(summary.risk.reasons.length, 4);
});

test('summarizePage ignores disabled dangerous buttons', () => {
  const summary = summarizePage({
    buttons: [{ text: 'Delete', disabled: true }],
  });
  assert.equal(summary.counts.buttons, 1);
  assert.equal(summary.counts.riskyButtons, 0);
  assert.equal(summary.buttons[0].risky, true);
  assert.equal(summary.risk.class, 'A');
});

test('summarizePage tolerates missing input', () => {
  const summary = summarizePage();
  assert.equal(summary.url, '');
  assert.equal(summary.title, '');
  assert.equal(summary.counts.tables, 0);
  assert.equal(summary.risk.class, 'A');
});
