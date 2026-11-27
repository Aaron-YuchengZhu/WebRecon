/** Markdown + Mermaid renderers for generic inventories. */
import { buildMenuTree, flattenTree, toMermaid } from '../discovery/menus.mjs';
import { apiIndex } from '../network/collect.mjs';

const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function renderPageMarkdown(page) {
  const L = [];
  const c = page.counts || {};
  L.push(`# ${page.title || page.itemId}`, '');
  L.push(`| Field | Value |`, '|---|---|');
  L.push(`| Page ID | ${esc(page.itemId)} |`);
  L.push(`| URL | ${esc(page.url)} |`);
  L.push(`| Route | ${esc(page.route?.path || '')} |`);
  L.push(`| Risk (observed) | ${esc(page.risk?.class || '?')} |`);
  L.push(`| Tables / Columns | ${c.tables ?? 0} / ${c.columns ?? 0} |`);
  L.push(`| Fields | ${c.fields ?? 0} |`);
  L.push(`| Buttons | ${c.buttons ?? 0} (risky ${c.riskyButtons ?? 0}) |`);
  L.push(`| Dialogs | ${c.dialogs ?? 0} |`, '');

  L.push('## Headings', '');
  L.push((page.headings || []).map((h) => `- ${h}`).join('\n') || '_none_', '');

  L.push('## Tables', '');
  if ((page.tables || []).length) {
    L.push('| # | Columns | Rows | Headers |', '|---|---|---|---|');
    page.tables.forEach((t, i) => {
      L.push(`| ${i + 1} | ${t.columnCount} | ${t.rowCount} | ${esc((t.headers || []).slice(0, 20).join(', '))} |`);
    });
  } else L.push('_none_');
  L.push('');

  L.push('## Form fields', '');
  if ((page.fields || []).length) {
    L.push('| Label | Tag | Type | Placeholder | Required |', '|---|---|---|---|---|');
    for (const f of page.fields) L.push(`| ${esc(f.label)} | ${f.tag} | ${f.type} | ${esc(f.placeholder)} | ${f.required ? 'yes' : ''} |`);
  } else L.push('_none_');
  L.push('');

  L.push('## Buttons', '');
  if ((page.buttons || []).length) {
    L.push('| Text | In row | Disabled | Risky |', '|---|---|---|---|');
    for (const b of page.buttons) L.push(`| ${esc(b.text) || '(no text)'} | ${b.inTableRow ? 'yes' : ''} | ${b.disabled ? 'yes' : ''} | ${b.risky ? 'yes' : ''} |`);
  } else L.push('_none_');
  L.push('');

  L.push('## Links', '');
  L.push((page.links || []).slice(0, 60).map((l) => `- [${esc(l.text) || l.href}](${l.href})`).join('\n') || '_none_', '');

  L.push('## Dialogs', '');
  L.push((page.dialogs || []).map((d) => `- ${esc(d.title) || '(untitled)'} — visible=${d.visible}, fields=${d.fieldCount}`).join('\n') || '_none_', '');

  L.push('## Network metadata', '');
  if ((page.network || []).length) {
    L.push('| Method | URL | Status | Type | ms |', '|---|---|---|---|---|');
    for (const n of page.network.slice(0, 100)) L.push(`| ${n.method} | ${esc(n.url)} | ${n.status ?? ''} | ${esc(n.type)} | ${n.durationMs ?? ''} |`);
  } else L.push('_none captured_');
  L.push('');

  L.push('## Open questions', '', '- Business purpose: UNKNOWN (structure only)', '- Button behaviour: not executed', '');
  return L.join('\n');
}

export function renderSystemTree(pages) {
  const L = ['# System Tree', ''];
  const menuPages = pages.filter((p) => (p.menuItems || []).length);
  const tree = buildMenuTree(menuPages.flatMap((p) => p.menuItems));
  L.push('## Menu tree', '', toMermaid(tree, 'App'), '');
  L.push('## Flat menu', '', '| Name | Depth | Route |', '|---|---|---|');
  for (const m of flattenTree(tree)) L.push(`| ${esc(m.name)} | ${m.depth} | ${m.href} |`);
  L.push('');

  L.push('## Pages', '', '| ID | Title | Route | Risk | Tables | Fields | Buttons |', '|---|---|---|---|---|---|---|');
  for (const p of pages) {
    L.push(`| ${p.itemId} | ${esc(p.title)} | ${esc(p.route?.path || '')} | ${p.risk?.class} | ${p.counts.tables} | ${p.counts.fields} | ${p.counts.buttons} |`);
  }
  L.push('', '## Page relationships (inferred)', '');
  L.push('```mermaid', 'graph LR');
  pages.forEach((p, i) => L.push(`  P${i + 1}["${esc(p.itemId)} ${esc(p.title).slice(0, 30)}"]`));
  const pairs = [];
  for (let a = 0; a < pages.length; a += 1) {
    for (let b = a + 1; b < pages.length; b += 1) {
      const A = new Set((pages[a].tables || []).flatMap((t) => t.headers || []));
      const shared = (pages[b].tables || []).flatMap((t) => t.headers || []).filter((h) => A.has(h));
      if (new Set(shared).size >= 3) pairs.push({ a: a + 1, b: b + 1, n: new Set(shared).size });
    }
  }
  for (const p of pairs) L.push(`  P${p.a} -. "shared ${p.n} columns" .-> P${p.b}`);
  L.push('```', '');
  L.push('_Shared column names are a hint, not proof of a shared data source._', '');
  return L.join('\n');
}

export function renderApiMarkdown(pages) {
  const all = pages.flatMap((p) => p.network || []);
  const index = apiIndex(all);
  const L = ['# API Inventory', '', `Endpoints observed: **${index.length}** (metadata only)`, ''];
  L.push('| Method | Path | Calls | Status | Types |', '|---|---|---|---|---|');
  for (const e of index) L.push(`| ${e.method} | ${esc(e.path)} | ${e.calls} | ${e.statuses.join(',')} | ${e.types.join(',')} |`);
  L.push('', '> Bodies are not stored. Query values are masked.', '');
  return L.join('\n');
}

export function renderCoverage(pages, queueState) {
  const total = queueState?.items?.length || pages.length;
  const explored = pages.length;
  const withTables = pages.filter((p) => p.counts.tables > 0).length;
  const withFields = pages.filter((p) => p.counts.fields > 0).length;
  const L = ['# Coverage Report', ''];
  L.push('| Metric | Value |', '|---|---|');
  L.push(`| Pages in queue | ${total} |`);
  L.push(`| Pages explored | ${explored} |`);
  L.push(`| Pages with tables | ${withTables} |`);
  L.push(`| Pages with form fields | ${withFields} |`);
  L.push(`| Pages needing review | ${(queueState?.items || []).filter((i) => i.status === 'needs_review').length} |`);
  L.push(`| Restricted | ${(queueState?.items || []).filter((i) => i.status === 'restricted').length} |`);
  L.push('', '> "Explored" means structure captured; it does not mean business logic understood.', '');
  return L.join('\n');
}

export function renderEvidenceLog(pages) {
  const L = ['# Evidence Log', '', '| ID | Claim | Level | Source |', '|---|---|---|---|'];
  for (const p of pages) {
    L.push(`| EV-${p.itemId} | Page structure captured | E1 | ${esc(p.url)} |`);
  }
  L.push('', 'Levels: E1 browser fact, E2 backend fact, E3 inference, E4 no evidence.', '');
  return L.join('\n');
}
