/** Turn a raw probe result into an inventory summary with risk hints. */
import { isDangerousLabel } from '../core/redact.mjs';

const STOP = new Set(['#', 'no.', '操作', 'actions', '操作列']);

export function summarizePage(raw) {
  const safe = raw || {};
  const headers = [...new Set((safe.tables || []).flatMap((t) => t.headers || []))].filter((h) => h && !STOP.has(h));

  const buttons = (safe.buttons || []).map((b) => ({
    ...b,
    risky: isDangerousLabel(b.text),
  }));

  const riskyButtons = buttons.filter((b) => b.risky && !b.disabled);
  const writeSignals = riskyButtons.length;

  const riskClass = writeSignals === 0 ? 'A' : writeSignals <= 3 ? 'B' : 'C';

  return {
    url: safe.url || '',
    title: safe.title || '',
    route: safe.route || { path: '' },
    headings: safe.headings || [],
    tabs: safe.tabs || [],
    tables: safe.tables || [],
    fields: safe.fields || [],
    buttons,
    links: safe.links || [],
    dialogs: safe.dialogs || [],
    pagination: Boolean(safe.pagination),
    menuItems: safe.menuItems || [],
    textSample: safe.textSample || '',
    counts: {
      tables: (safe.tables || []).length,
      columns: headers.length,
      fields: (safe.fields || []).length,
      buttons: buttons.length,
      riskyButtons: riskyButtons.length,
      links: (safe.links || []).length,
      dialogs: (safe.dialogs || []).length,
      tabs: (safe.tabs || []).length,
    },
    risk: {
      class: riskClass,
      reasons: riskyButtons.slice(0, 8).map((b) => `risky control: ${b.text || '(no text)'}`),
    },
  };
}
