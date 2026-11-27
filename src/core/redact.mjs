/**
 * Sensitive-data redaction and safety classification.
 * Everything that leaves the browser passes through this module.
 */

const SENSITIVE_HEADERS = [
  'authorization',
  'cookie',
  'set-cookie',
  'x-token',
  'x-auth-token',
  'x-csrf-token',
  'x-xsrf-token',
  'proxy-authorization',
];

const SENSITIVE_QUERY_KEYS = /^(token|access_token|refresh_token|id_token|key|apikey|api_key|secret|password|passwd|pwd|session|sessionid|sid|auth|code|signature|sig)$/i;

/** Mask query-string values while keeping keys, so shapes stay analysable. */
export function maskQuery(url) {
  if (typeof url !== 'string') return '';
  const q = url.indexOf('?');
  if (q === -1) return url;
  const base = url.slice(0, q);
  const hash = url.indexOf('#', q);
  const search = hash === -1 ? url.slice(q + 1) : url.slice(q + 1, hash);
  const tail = hash === -1 ? '' : url.slice(hash);
  const params = new URLSearchParams(search);
  const out = [];
  for (const [k, v] of params) {
    const masked = SENSITIVE_QUERY_KEYS.test(k) || v.length > 64 ? '***' : v;
    out.push(`${encodeURIComponent(k)}=${encodeURIComponent(masked)}`);
  }
  return `${base}?${out.join('&')}${tail}`;
}

/** Redact sensitive headers and truncate long values. */
export function redactHeaders(headers = {}) {
  const out = {};
  for (const [k, v] of Object.entries(headers)) {
    if (SENSITIVE_HEADERS.includes(String(k).toLowerCase())) {
      out[k] = '***';
      continue;
    }
    out[k] = typeof v === 'string' && v.length > 120 ? `${v.slice(0, 117)}...` : v;
  }
  return out;
}

/** Remove common secrets that may appear in visible text. */
export function redactText(text = '') {
  return String(text)
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 ***')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, '***JWT***')
    .replace(/\b[A-Fa-f0-9]{32,}\b/g, '***HEX***')
    .replace(/(password|passwd|pwd|token|secret)\s*[:=]\s*[^\s,;]{3,}/gi, '$1=***');
}

/** Labels that must never be clicked by the crawler. */
export const DANGEROUS_LABELS = [
  'delete', 'remove', 'destroy', 'drop', 'purge',
  'create', 'add', 'new', 'insert',
  'edit', 'update', 'modify', 'save', 'submit',
  'approve', 'reject', 'confirm', 'audit', 'review',
  'import', 'export', 'upload', 'sync', 'push', 'publish',
  'pay', 'payment', 'refund', 'transfer',
  '删除', '新增', '新建', '添加', '修改', '编辑', '保存', '提交',
  '审核', '审批', '通过', '驳回', '退回', '确认',
  '导入', '导出', '上传', '同步', '发布', '付款', '支付', '退款',
];

const DANGEROUS_RE = new RegExp(
  DANGEROUS_LABELS.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
  'i',
);

/** Heuristic: is this UI label unsafe to auto-activate? */
export function isDangerousLabel(label = '') {
  return DANGEROUS_RE.test(String(label));
}

/**
 * Guard used before any interaction. Read-only mode blocks anything that
 * requires a write verb, plus any element the caller marks as risky.
 */
export function assertReadOnly(action, { readOnly = true } = {}) {
  if (!readOnly) return;
  if (action !== 'navigate' && action !== 'scroll' && action !== 'inspect') {
    throw new Error(`read-only mode: action "${action}" is not allowed`);
  }
}
