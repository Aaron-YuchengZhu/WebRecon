/** Bounded, resumable, read-only page crawler. */
import fs from 'node:fs';
import path from 'node:path';
import { CdpClient, listTargets, pickTarget, sleep } from '../browser/cdp.mjs';
import { PROBE_SOURCE } from '../inspector/probe.mjs';
import { summarizePage } from '../inspector/summarize.mjs';
import { NetworkCollector } from '../network/collect.mjs';
import { assertOrigin } from '../core/config.mjs';
import { isDangerousLabel } from '../core/redact.mjs';
import { ensureDir, writeJson, appendJsonl } from '../core/fsutil.mjs';

export class Queue {
  constructor(file) {
    this.file = file;
    this.state = { items: [], startedAt: null, updatedAt: null };
    if (fs.existsSync(file)) {
      this.state = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  }

  add(url, { name = '', risk = 'A' } = {}) {
    if (this.state.items.some((i) => i.url === url)) return false;
    this.state.items.push({
      id: `P${String(this.state.items.length + 1).padStart(3, '0')}`,
      url,
      name,
      risk,
      status: 'queued',
      attempts: 0,
      discoveredAt: new Date().toISOString(),
    });
    this.save();
    return true;
  }

  next() {
    return this.state.items.find((i) => i.status === 'queued' || i.status === 'failed');
  }

  setStatus(id, status, patch = {}) {
    const item = this.state.items.find((i) => i.id === id);
    if (!item) return;
    Object.assign(item, patch, { status, updatedAt: new Date().toISOString() });
    this.save();
  }

  pending() { return this.state.items.filter((i) => i.status === 'queued' || i.status === 'failed').length; }

  save() {
    this.state.updatedAt = new Date().toISOString();
    if (!this.state.startedAt) this.state.startedAt = this.state.updatedAt;
    ensureDir(path.dirname(this.file));
    fs.writeFileSync(this.file, JSON.stringify(this.state, null, 2));
  }
}

export async function runCrawl({ cfg, queue, log = () => {} }) {
  const started = Date.now();
  const targets = await listTargets(cfg.host, cfg.port);
  const target = pickTarget(targets);
  const client = await CdpClient.connect(target);
  const collector = new NetworkCollector({ saveBodies: cfg.saveBodies });
  await client.enableDomains({ network: true });
  const detach = collector.attach(client);

  const pagesDir = path.join(cfg.out, 'pages');
  ensureDir(pagesDir);
  const results = [];

  try {
    let done = 0;
    while (done < cfg.maxPages) {
      if (Date.now() - started > cfg.maxRuntimeMs) { log('runtime limit reached, stopping'); break; }
      if (fs.existsSync(path.join(cfg.out, 'STOP'))) { log('STOP flag found, halting'); break; }
      const item = queue.next();
      if (!item) break;

      try {
        assertOrigin(item.url, cfg.allowOrigin);
      } catch (err) {
        queue.setStatus(item.id, 'restricted', { reason: err.message });
        log(`skip ${item.id}: ${err.message}`);
        continue;
      }

      if (item.risk === 'C') {
        queue.setStatus(item.id, 'restricted', { reason: 'risk C pages require explicit approval' });
        log(`skip ${item.id}: risk C`);
        continue;
      }

      queue.setStatus(item.id, 'exploring', { attempts: item.attempts + 1 });
      collector.take();
      log(`navigate ${item.id} ${item.url}`);

      try {
        await client.navigate(item.url, { timeoutMs: cfg.requestTimeoutMs, stableMs: cfg.stableMs });
        const raw = await client.evaluate(PROBE_SOURCE);
        const summary = summarizePage(raw);
        const captured = collector.take();

        if (summary.risk.class === 'C') {
          queue.setStatus(item.id, 'needs_review', {
            observedRisk: 'C',
            discoveredChildren: [],
          });
        } else {
          queue.setStatus(item.id, 'explored', { observedRisk: summary.risk.class });
        }

        writeJson(path.join(pagesDir, `${item.id}.json`), { itemId: item.id, ...summary, network: captured });
        appendJsonl(path.join(cfg.out, 'events.jsonl'), { at: new Date().toISOString(), id: item.id, event: 'explored', counts: summary.counts });

        results.push({ id: item.id, dbId: item.id, url: item.url, counts: summary.counts, risk: summary.risk.class });
        done += 1;

        for (const link of summary.links || []) {
          const href = link.href || '';
          if (!href || href.startsWith('javascript') || href === '#') continue;
          if (isDangerousLabel(link.text)) continue;
          let abs;
          try { abs = new URL(href, item.url).toString(); } catch { continue; }
          if (new URL(abs).origin !== new URL(cfg.allowOrigin).origin) continue;
          queue.add(abs, { name: link.text, risk: 'A' });
        }

        // SPA menus are often <a> without navigable hrefs; enqueue their routes too.
        for (const m of summary.menuItems || []) {
          const href = m.href || '';
          if (!href || href.startsWith('javascript') || href === '#') continue;
          if (isDangerousLabel(m.text)) continue;
          let abs;
          try { abs = new URL(href, item.url).toString(); } catch { continue; }
          if (new URL(abs).origin !== new URL(cfg.allowOrigin).origin) continue;
          queue.add(abs, { name: m.text, risk: 'A' });
        }
      } catch (err) {
        const attempts = (item.attempts || 0) + 1;
        queue.setStatus(item.id, attempts <= cfg.retries ? 'failed' : 'failed', { reason: err.message, attempts });
        log(`fail ${item.id}: ${err.message}`);
      }
      await sleep(150);
    }
  } finally {
    detach();
    client.close();
  }

  return results;
}
