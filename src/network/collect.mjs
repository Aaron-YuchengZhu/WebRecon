/** Passive network metadata collector. Records shape, never bodies. */
import { maskQuery, redactHeaders } from '../core/redact.mjs';

export class NetworkCollector {
  constructor({ saveBodies = false } = {}) {
    this.saveBodies = saveBodies;
    this.requests = new Map();
    this.records = [];
  }

  attach(client) {
    const offReq = client.on('Network.requestWillBeSent', (p) => {
      const r = p.request || {};
      this.requests.set(p.requestId, {
        id: p.requestId,
        method: r.method,
        url: maskQuery(r.url || ''),
        type: p.type || '',
        at: Date.now(),
        requestHeaders: redactHeaders(r.headers || {}),
        postDataShape: this.saveBodies ? shapeOf(r.postData) : undefined,
      });
    });

    const offRes = client.on('Network.responseReceived', (p) => {
      const rec = this.requests.get(p.requestId);
      if (!rec) return;
      rec.status = p.response?.status;
      rec.mimeType = p.response?.mimeType;
      rec.responseHeaders = redactHeaders(p.response?.headers || {});
      rec.durationMs = Date.now() - rec.at;
      this.records.push(rec);
      this.requests.delete(p.requestId);
    });

    const offFail = client.on('Network.loadingFailed', (p) => {
      const rec = this.requests.get(p.requestId);
      if (!rec) return;
      rec.status = 0;
      rec.failed = p.errorText || 'failed';
      rec.durationMs = Date.now() - rec.at;
      this.records.push(rec);
      this.requests.delete(p.requestId);
    });

    return () => { offReq(); offRes(); offFail(); };
  }

  take() {
    const out = this.records.slice();
    this.records = [];
    return out;
  }
}

/** Describe the top-level shape of a payload without keeping its content. */
export function shapeOf(text) {
  if (!text) return undefined;
  try {
    const v = JSON.parse(text);
    return describe(v);
  } catch {
    return { kind: 'raw', length: text.length };
  }
}

function describe(v, depth = 0) {
  if (depth > 2) return '...';
  if (v === null) return 'null';
  if (Array.isArray(v)) return { kind: 'array', length: v.length, item: v.length ? describe(v[0], depth + 1) : null };
  if (typeof v === 'object') {
    const keys = Object.keys(v).slice(0, 30);
    return { kind: 'object', keys, fields: Object.fromEntries(keys.map((k) => [k, describe(v[k], depth + 1)])) };
  }
  return typeof v;
}

export function apiIndex(records) {
  const map = new Map();
  for (const r of records) {
    let path = r.url;
    try {
      const u = new URL(r.url);
      path = u.pathname;
    } catch { /* keep raw */ }
    const key = `${r.method} ${path}`;
    const cur = map.get(key) || { method: r.method, path, calls: 0, statuses: new Set(), types: new Set() };
    cur.calls += 1;
    cur.statuses.add(r.status);
    cur.types.add(r.type);
    map.set(key, cur);
  }
  return [...map.values()].map((v) => ({
    ...v,
    statuses: [...v.statuses],
    types: [...v.types],
  })).sort((a, b) => a.path.localeCompare(b.path));
}
