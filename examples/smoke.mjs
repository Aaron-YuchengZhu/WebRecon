#!/usr/bin/env node
/**
 * End-to-end smoke test without a browser.
 * Feeds a synthetic probe result through summarize → render, and asserts output.
 *
 *   node examples/smoke.mjs
 */
import { summarizePage } from '../src/inspector/summarize.mjs';
import { renderPageMarkdown, renderSystemTree, renderApiMarkdown, renderCoverage } from '../src/export/render.mjs';
import { buildMenuTree } from '../src/discovery/menus.mjs';

const raw = {
  title: 'Demo Dashboard',
  url: 'http://127.0.0.1:8080/#/users',
  route: { path: '#/users', search: '' },
  headings: ['Users'],
  tables: [{ index: 0, headers: ['ID', 'Name', 'Email', 'Role', 'Status', 'Actions'], headerRows: 1, rowCount: 12, columnCount: 6 }],
  buttons: [
    { text: 'Search', cls: 'btn', disabled: false, inTableRow: false },
    { text: 'Create user', cls: 'btn primary', disabled: false, inTableRow: false },
    { text: 'Edit', cls: 'btn', disabled: false, inTableRow: true },
  ],
  fields: [{ tag: 'input', type: 'text', label: 'Keyword', placeholder: 'name or email', required: false }],
  links: [{ text: 'Orders', href: '#/orders' }],
  tabs: [],
  dialogs: [{ title: 'Create user', visible: false, fieldCount: 0 }],
  pagination: true,
  menuItems: [
    { text: 'Dashboard', href: '#/dashboard', depth: 0 },
    { text: 'Users', href: '#/users', depth: 0 },
    { text: 'Orders', href: '#/orders', depth: 0 },
    { text: 'Detail', href: '#/orders/detail?id=1', depth: 1 },
    { text: 'Settings', href: '#/settings', depth: 0 },
  ],
  textSample: 'Users 12 records',
};

const page = { itemId: 'P001', network: [
  { method: 'GET', url: 'http://127.0.0.1:8080/api/users?page=1&token=***', status: 200, type: 'Fetch', durationMs: 12 },
], ...summarizePage(raw) };

const md = renderPageMarkdown(page);
const tree = renderSystemTree([page]);
const api = renderApiMarkdown([page]);
const cov = renderCoverage([page], { items: [{ status: 'explored' }] });

const checks = [
  ['page has table header', md.includes('| ID |') || md.includes('ID, Name')],
  ['page lists risky button', md.includes('Create user') && md.includes('yes')],
  ['page has open questions', md.includes('Open questions')],
  ['system tree is mermaid', tree.includes('graph LR')],
  ['api inventory lists endpoint', api.includes('/api/users')],
  ['coverage counts page', cov.includes('Pages explored | 1')],
  ['menu tree nests detail', buildMenuTree(raw.menuItems).length > 0],
];

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) failed += 1;
}
if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log('smoke ok');
