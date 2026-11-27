/** Run configuration: whitelist, limits, output layout. */
import path from 'node:path';

export const DEFAULTS = {
  port: 9222,
  host: '127.0.0.1',
  maxPages: 20,
  maxRuntimeMs: 10 * 60 * 1000,
  requestTimeoutMs: 30 * 1000,
  stableMs: 800,
  retries: 1,
  readOnly: true,
  saveBodies: false,
  screenshot: false,
};

export function loadConfig(argv = process.argv.slice(2)) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const raw = a.slice(2);
    // Accept both --max-pages and --maxPages.
    const key = raw.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[key] = true;
    else { args[key] = next; i += 1; }
  }
  const cfg = { ...DEFAULTS };
  for (const k of ['port', 'maxPages', 'maxRuntimeMs', 'requestTimeoutMs', 'stableMs', 'retries']) {
    if (args[k] !== undefined) cfg[k] = Number(args[k]);
  }
  for (const k of ['readOnly', 'saveBodies', 'screenshot']) {
    if (args[k] !== undefined) cfg[k] = args[k] !== 'false';
  }
  cfg.host = args.host || cfg.host;
  cfg.out = path.resolve(args.out || './out');
  cfg.allowOrigin = args.allowOrigin || '';
  cfg.screenshot = cfg.screenshot || Boolean(args.screenshot);
  return cfg;
}

/** Every navigation target must match an explicitly allowed origin. */
export function isOriginAllowed(url, allowOrigin) {
  if (!allowOrigin) return false;
  try {
    const u = new URL(url);
    return u.origin === new URL(allowOrigin).origin;
  } catch {
    return false;
  }
}

export function assertOrigin(url, allowOrigin) {
  if (!isOriginAllowed(url, allowOrigin)) {
    throw new Error(`blocked by allow-origin: ${url} (allowed: ${allowOrigin || 'none'})`);
  }
}
