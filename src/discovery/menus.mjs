/** Extract a menu tree from already-rendered DOM data (no clicking). */
export function buildMenuTree(menuItems = [], routePattern = /#/) {
  const items = menuItems
    .filter((m) => m && m.text)
    .map((m) => ({
      name: m.text,
      href: m.href || '',
      depth: Number.isFinite(m.depth) ? m.depth : 0,
      isRoute: routePattern.test(m.href || ''),
    }));

  const seen = new Set();
  const unique = [];
  for (const it of items) {
    const key = `${it.name}|${it.href}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(it);
  }

  const roots = [];
  const stack = [];
  for (const node of unique) {
    const entry = { ...node, children: [] };
    while (stack.length && stack[stack.length - 1].depth >= entry.depth) stack.pop();
    if (stack.length) stack[stack.length - 1].children.push(entry);
    else roots.push(entry);
    stack.push(entry);
  }
  return roots;
}

export function flattenTree(tree, depth = 0, out = []) {
  for (const n of tree) {
    out.push({ name: n.name, href: n.href, depth, isRoute: n.isRoute });
    flattenTree(n.children, depth + 1, out);
  }
  return out;
}

export function toMermaid(tree, title = 'Menu') {
  const lines = ['```mermaid', 'graph LR', `  ROOT["${escapeLabel(title)}"]`];
  let i = 0;
  const walk = (nodes, parent) => {
    for (const n of nodes) {
      i += 1;
      const id = `N${i}`;
      lines.push(`  ${id}["${escapeLabel(n.name)}"]`);
      lines.push(`  ${parent} --> ${id}`);
      walk(n.children, id);
    }
  };
  walk(tree, 'ROOT');
  lines.push('```');
  return lines.join('\n');
}

function escapeLabel(s) {
  return String(s).replace(/"/g, "'").slice(0, 60);
}
