#!/usr/bin/env node
/**
 * WebRecon CLI — controlled, read-only exploration.
 *
 *   node src/cli.mjs doctor  --port 9222
 *   node src/cli.mjs scan    --allow-origin http://127.0.0.1:8080 --url "/#/dashboard" --max-pages 5
 *   node src/cli.mjs build   --out ./out
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './core/config.mjs';
import { ensureDir, readJson, writeJson } from './core/fsutil.mjs';
import { listTargets } from './browser/cdp.mjs';
import { Queue, runCrawl } from './crawler/runner.mjs';
import {
  renderApiMarkdown, renderCoverage, renderEvidenceLog,
  renderPageMarkdown, renderSystemTree,
} from './export/render.mjs';

const argv = process.argv.slice(2);
const command = argv[0] || 'help';
const cfg = loadConfig(argv.slice(1));
const log = (m) => console.log(`[web-recon] ${m}`);

async function doctor() {
  const t = await listTargets(cfg.host, cfg.port);
  log(`browser reachable at ${cfg.host}:${cfg.port}, targets=${t.length}`);
  for (const x of t.slice(0, 5)) log(`  ${x.type} ${x.url}`);
}

async function scan() {
  const startUrl = cfg.allowOrigin ? new URL(argv.includes('--url') ? valueOf('--url') : '/', cfg.allowOrigin).toString() : null;
  if (!cfg.allowOrigin) throw new Error('--allow-origin is required (e.g. --allow-origin http://127.0.0.1:8080)');
  if (!startUrl) throw new Error('a start URL is required');
  ensureDir(cfg.out);
  const queueFile = path.join(cfg.out, 'queue.json');
  const queue = new Queue(queueFile);
  const isNew = queue.state.items.length === 0;
  if (isNew) queue.add(startUrl, { name: 'entry', risk: 'A' });
  log(`queue: ${queue.state.items.length} items, pending ${queue.pending()}`);
  const results = await runCrawl({ cfg, queue, log });
  log(`explored ${results.length} page(s) this run`);
  buildArtifacts(cfg.out);
}

function valueOf(flag) {
  const i = argv.indexOf(flag);
  return i === -1 ? undefined : argv[i + 1];
}

function buildArtifacts(out) {
  const pagesDir = path.join(out, 'pages');
  if (!fs.existsSync(pagesDir)) { log('no pages to build'); return; }
  const pages = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.json'))
    .map((f) => readJson(path.join(pagesDir, f)))
    .filter(Boolean);

  ensureDir(path.join(out, 'docs'));
  for (const p of pages) {
    fs.writeFileSync(path.join(out, 'docs', `${p.itemId}.md`), renderPageMarkdown(p));
  }
  fs.writeFileSync(path.join(out, 'docs', 'System_Tree.md'), renderSystemTree(pages));
  fs.writeFileSync(path.join(out, 'docs', 'API_Inventory.md'), renderApiMarkdown(pages));
  fs.writeFileSync(path.join(out, 'docs', 'Coverage_Report.md'), renderCoverage(pages, readJson(path.join(out, 'queue.json'))));
  fs.writeFileSync(path.join(out, 'docs', 'Evidence_Log.md'), renderEvidenceLog(pages));
  writeJson(path.join(out, 'summary.json'), {
    generatedAt: new Date().toISOString(),
    pages: pages.length,
    endpoints: apiIndexCount(pages),
  });
  log(`docs written to ${path.join(out, 'docs')}`);
}

function apiIndexCount(pages) {
  const s = new Set();
  for (const p of pages) {
    for (const n of p.network || []) {
      try { s.add(`${n.method} ${new URL(n.url).pathname}`); } catch { s.add(`${n.method} ${n.url}`); }
    }
  }
  return s.size;
}

function help() {
  console.log(`web-recon — agent-assisted web application reverse engineering

Usage:
  web-recon doctor [--host 127.0.0.1] [--port 9222]
  web-recon scan   --allow-origin <origin> [--url <path>] [options]
  web-recon build  --out <dir>

Scan options:
  --allow-origin <origin>     Required. Only this origin may be navigated.
  --url <path>                Start path, resolved against --allow-origin.
  --max-pages <n>             Page budget for this run (default 20).
  --max-runtime-ms <n>        Time budget (default 600000).
  --request-timeout-ms <n>    Per-page navigation timeout (default 30000).
  --stable-ms <n>             Settle delay after navigation (default 800).
  --retries <n>               Retry count for failed pages (default 1).
  --out <dir>                 Output directory (default ./out).
  --save-bodies               Store request body shapes (off by default).
  --screenshot                Capture a screenshot per page (off by default).

Safety:
  Read-only by design. Dangerous controls are detected and reported, never activated.
  Create <out>/STOP to halt. See docs/Safety.md.`);
}

const commands = { doctor, scan, build: () => buildArtifacts(cfg.out), help };
try {
  const fn = commands[command];
  if (!fn) { help(); process.exit(1); }
  await fn();
} catch (err) {
  console.error(`[web-recon] error: ${err.message}`);
  process.exit(1);
}
