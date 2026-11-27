import test from 'node:test';
import assert from 'node:assert/strict';

import {
  renderPageMarkdown,
  renderApiMarkdown,
  renderCoverage,
} from '../src/export/render.mjs';

function makePage() {
  return {
    itemId: 'P1',
    title: 'Dashboard',
    url: 'http://127.0.0.1:8080/#/dashboard',
    route: { path: '#/dashboard', search: '' },
    risk: { class: 'A', reasons: [] },
    counts: {
      tables: 1,
      columns: 3,
      fields: 2,
      buttons: 2,
      riskyButtons: 1,
      links: 1,
      dialogs: 1,
      tabs: 0,
    },
    headings: ['Overview', 'Recent orders'],
    tables: [{ index: 0, columnCount: 3, rowCount: 5, headers: ['ID', 'Name', 'Status'] }],
    fields: [
      { label: 'Search', tag: 'input', type: 'search', placeholder: 'Keywords', required: false },
    ],
    buttons: [
      { text: '查看', inTableRow: true, disabled: false, risky: false },
      { text: '新增', inTableRow: false, disabled: false, risky: true },
    ],
    links: [{ text: 'Orders', href: '#/orders' }],
    dialogs: [{ title: 'New item', visible: false, fieldCount: 3 }],
    network: [
      {
        method: 'GET',
        url: 'http://127.0.0.1:8080/api/users?page=2',
        status: 200,
        type: 'Fetch',
        durationMs: 12,
      },
    ],
  };
}

test('renderPageMarkdown produces tables and an open-questions section', () => {
  const md = renderPageMarkdown(makePage());
  assert.ok(md.includes('# Dashboard'));
  assert.ok(md.includes('| Field | Value |'));
  assert.ok(md.includes('| ID, Name, Status |'));
  assert.ok(md.includes('## Tables'));
  assert.ok(md.includes('| # | Columns | Rows | Headers |'));
  assert.ok(md.includes('## Open questions'));
  assert.ok(md.includes('## Buttons'));
  assert.ok(md.includes('| 新增 |'));
});

test('renderPageMarkdown tolerates a minimal page object', () => {
  const md = renderPageMarkdown({ itemId: 'P2' });
  assert.ok(md.includes('# P2'));
  assert.ok(md.includes('## Open questions'));
});

test('renderApiMarkdown lists observed endpoints', () => {
  const md = renderApiMarkdown([makePage()]);
  assert.ok(md.includes('# API Inventory'));
  assert.ok(md.includes('| Method | Path |'));
  assert.ok(md.includes('| GET | /api/users |'));
});

test('renderApiMarkdown handles an empty page list', () => {
  assert.doesNotThrow(() => renderApiMarkdown([]));
  assert.ok(renderApiMarkdown([]).includes('# API Inventory'));
});

test('renderCoverage reports queue and page metrics', () => {
  const queueState = {
    items: [{ status: 'needs_review' }, { status: 'restricted' }, { status: 'done' }],
  };
  const md = renderCoverage([makePage()], queueState);

  assert.ok(md.includes('# Coverage Report'));
  assert.ok(md.includes('| Pages in queue | 3 |'));
  assert.ok(md.includes('| Pages explored | 1 |'));
  assert.ok(md.includes('| Pages with tables | 1 |'));
  assert.ok(md.includes('| Pages with form fields | 1 |'));
  assert.ok(md.includes('| Pages needing review | 1 |'));
  assert.ok(md.includes('| Restricted | 1 |'));
});

test('renderCoverage works without a queue state', () => {
  assert.doesNotThrow(() => renderCoverage([makePage()]));
  assert.ok(renderCoverage([makePage()]).includes('| Pages in queue | 1 |'));
});
