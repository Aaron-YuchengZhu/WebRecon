import test from 'node:test';
import assert from 'node:assert/strict';

import { buildMenuTree, flattenTree, toMermaid } from '../src/discovery/menus.mjs';

const RAW_MENU = [
  { text: 'Dashboard', href: '#/dashboard', depth: 0 },
  { text: 'Users', href: '#/users', depth: 0 },
  { text: 'Catalog', href: '', depth: 0 },
  { text: 'Items', href: '#/items', depth: 1 },
  { text: 'Orders', href: '#/orders', depth: 1 },
  { text: 'Settings', href: '#/settings', depth: 0 },
];

test('buildMenuTree nests depth-1 entries under their parent', () => {
  const tree = buildMenuTree(RAW_MENU);
  assert.equal(tree.length, 4);
  assert.deepEqual(tree.map((n) => n.name), ['Dashboard', 'Users', 'Catalog', 'Settings']);

  const catalog = tree.find((n) => n.name === 'Catalog');
  assert.ok(catalog);
  assert.deepEqual(catalog.children.map((n) => n.name), ['Items', 'Orders']);
  assert.equal(catalog.children[0].depth, 1);
  assert.equal(catalog.children[0].isRoute, true);
  assert.deepEqual(tree[0].children, []);
});

test('buildMenuTree ignores entries without text and de-duplicates them', () => {
  const tree = buildMenuTree([
    { text: 'Home', href: '#/home', depth: 0 },
    { text: '', href: '#/empty', depth: 0 },
    { text: 'Home', href: '#/home', depth: 0 },
  ]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].name, 'Home');
});

test('flattenTree returns entries with absolute depth', () => {
  const flat = flattenTree(buildMenuTree(RAW_MENU));
  assert.deepEqual(flat.map((n) => n.name), [
    'Dashboard',
    'Users',
    'Catalog',
    'Items',
    'Orders',
    'Settings',
  ]);
  assert.deepEqual(flat.map((n) => n.depth), [0, 0, 0, 1, 1, 0]);
  assert.equal(flat[3].href, '#/items');
});

test('toMermaid emits a graph LR with the root and menu nodes', () => {
  const mermaid = toMermaid(buildMenuTree(RAW_MENU), 'Acme Demo');
  assert.ok(mermaid.includes('```mermaid'));
  assert.ok(mermaid.includes('graph LR'));
  assert.ok(mermaid.includes('ROOT["Acme Demo"]'));
  assert.ok(mermaid.includes('N1["Dashboard"]'));
  assert.ok(mermaid.includes('N3["Catalog"]'));
  assert.ok(mermaid.includes('ROOT --> N1'));
  assert.ok(mermaid.includes('N3 --> N4'));
  assert.ok(mermaid.trimEnd().endsWith('```'));
});
