/** Minimal Chrome DevTools Protocol client over WebSocket (no dependencies). */

export async function listTargets(host = '127.0.0.1', port = 9222) {
  const res = await fetch(`http://${host}:${port}/json/list`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`cannot list targets: HTTP ${res.status}`);
  return res.json();
}

export function pickTarget(targets, { urlIncludes, type = 'page' } = {}) {
  const pages = targets.filter((t) => t.type === type && t.webSocketDebuggerUrl);
  if (!pages.length) throw new Error('no debuggable page target found');
  if (urlIncludes) {
    const hit = pages.find((t) => (t.url || '').includes(urlIncludes));
    if (!hit) throw new Error(`no page target matching "${urlIncludes}"`);
    return hit;
  }
  return pages[0];
}

export class CdpClient {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Map();
    ws.addEventListener('message', (ev) => this.#onMessage(ev));
    ws.addEventListener('close', () => {
      for (const { reject } of this.pending.values()) reject(new Error('CDP socket closed'));
      this.pending.clear();
    });
  }

  static async connect(target, timeoutMs = 10000) {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP connect timeout')), timeoutMs);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP connect failed')); }, { once: true });
    });
    return new CdpClient(ws);
  }

  #onMessage(ev) {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.id && this.pending.has(msg.id)) {
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message || 'CDP error'} (${msg.error.code})`));
      else resolve(msg.result);
      return;
    }
    if (msg.method) {
      for (const fn of this.listeners.get(msg.method) || []) fn(msg.params);
    }
  }

  send(method, params = {}, timeoutMs = 20000) {
    this.seq += 1;
    const id = this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
    return () => this.listeners.get(method).delete(fn);
  }

  async evaluate(expression, { awaitPromise = true, returnByValue = true } = {}) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise, returnByValue });
    if (r.exceptionDetails) throw new Error(`page evaluate failed: ${r.exceptionDetails.text}`);
    return r.result?.value;
  }

  async enableDomains({ network = false, dom = false } = {}) {
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    if (dom) await this.send('DOM.enable');
    if (network) await this.send('Network.enable');
  }

  async navigate(url, { timeoutMs = 30000, stableMs = 800 } = {}) {
    await this.send('Page.navigate', { url }, timeoutMs);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const ready = await this.evaluate('document.readyState');
      if (ready === 'complete') break;
      await sleep(150);
    }
    await sleep(stableMs);
  }

  async screenshot() {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    return r.data;
  }

  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
