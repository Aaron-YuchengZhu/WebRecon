/**
 * In-page structural probe. Returns plain data only — no writes, no clicks.
 * Kept as a string so it can be sent through Runtime.evaluate as one expression.
 */
export const PROBE_SOURCE = `(() => {
  const txt = (el) => (el && (el.innerText || el.textContent) || '').trim().replace(/\\s+/g, ' ');
  const vis = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const uniq = (arr) => [...new Set(arr.filter(Boolean))];

  const tables = [...document.querySelectorAll('table')].map((t, i) => {
    const heads = [...t.querySelectorAll('thead tr')].map((tr) => [...tr.children].map(txt));
    const first = heads[0] || [...(t.rows[0]?.children || [])].map(txt);
    return {
      index: i,
      headers: uniq(first),
      headerRows: heads.length,
      rowCount: t.rows.length ? Math.max(0, t.rows.length - heads.length) : 0,
      columnCount: first.length,
    };
  }).filter((t) => t.headers.length > 0);

  const buttons = [...document.querySelectorAll('button, [role="button"], a.button, .el-button')]
    .filter(vis)
    .map((b) => ({
      text: txt(b).slice(0, 60),
      cls: String(b.className || '').slice(0, 80),
      disabled: !!(b.disabled || b.getAttribute('aria-disabled') === 'true' || /is-disabled/.test(String(b.className))),
      inTableRow: !!b.closest('tbody tr'),
    }));

  const fields = [...document.querySelectorAll('input, select, textarea')].map((el) => {
    const id = el.id;
    let label = '';
    if (id) {
      const l = document.querySelector('label[for="' + CSS.escape(id) + '"]');
      if (l) label = txt(l);
    }
    if (!label && el.closest('label')) label = txt(el.closest('label'));
    if (!label) {
      const wrap = el.closest('.el-form-item, .form-item, .field, td');
      const lb = wrap && wrap.querySelector('label, .el-form-item__label');
      if (lb) label = txt(lb);
    }
    return {
      tag: el.tagName.toLowerCase(),
      type: el.getAttribute('type') || '',
      label: label.slice(0, 60),
      placeholder: (el.getAttribute('placeholder') || '').slice(0, 60),
      name: el.getAttribute('name') || '',
      required: !!(el.required || el.getAttribute('aria-required') === 'true'),
    };
  }).filter((f) => f.type !== 'hidden');

  const links = [...document.querySelectorAll('a[href]')]
    .filter(vis)
    .map((a) => ({ text: txt(a).slice(0, 60), href: a.getAttribute('href') }))
    .slice(0, 200);

  const tabs = uniq([...document.querySelectorAll('[role="tab"], .el-tabs__item, .nav-tabs li')].map(txt));

  const dialogs = [...document.querySelectorAll('[role="dialog"], .el-dialog, .modal')]
    .map((d) => ({
      title: txt(d.querySelector('.el-dialog__title, .modal-title, h1, h2, h3')).slice(0, 60),
      visible: vis(d),
      fieldCount: d.querySelectorAll('input, select, textarea').length,
    }));

  const pagination = !!document.querySelector('.el-pagination, .pagination, [aria-label*="page" i]');

  const menuItems = [...document.querySelectorAll('aside a, .el-menu a, .el-menu-item, .sidebar a, nav a')]
    .filter(vis)
    .map((a) => ({
      text: txt(a).slice(0, 60),
      href: a.getAttribute('href') || '',
      depth: (a.closest('.el-submenu, .el-sub-menu, ul ul') ? 1 : 0),
    }));

  return {
    title: document.title,
    url: location.href,
    route: { path: location.hash || location.pathname, search: location.search },
    headings: uniq([...document.querySelectorAll('h1,h2,h3')].map(txt)).slice(0, 30),
    tables,
    buttons,
    fields,
    links,
    tabs,
    dialogs,
    pagination,
    menuItems,
    textSample: txt(document.body).slice(0, 2000),
  };
})()`;
