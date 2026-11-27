#!/usr/bin/env node
/**
 * Static host + mock API for the fictional "Acme Inventory Demo".
 * Zero dependencies: node:http and node:fs only.
 *
 * Logs only method + path. Query strings, headers and bodies are never logged.
 */
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// ---------------------------------------------------------------------------
// Fictional demo data. Every name, company and address below is invented.
// ---------------------------------------------------------------------------

const ROLES = ['Admin', 'Operator', 'Viewer'];
const STATUSES = ['active', 'disabled'];

const users = Array.from({ length: 12 }, (_, i) => {
  const id = i + 1;
  return {
    id,
    name: `Demo User ${id}`,
    email: `user${id}@example.com`,
    role: ROLES[i % ROLES.length],
    status: STATUSES[i % STATUSES.length],
    createdAt: `2026-10-${String((i % 27) + 1).padStart(2, '0')}`,
  };
});

const items = [
  { id: 1, sku: 'SKU-1001', name: 'Spruce Table', category: 'Furniture', stock: 42, price: 1280.0, status: 'active' },
  { id: 2, sku: 'SKU-1002', name: 'Folding Chair', category: 'Furniture', stock: 18, price: 550.0, status: 'active' },
  { id: 3, sku: 'SKU-2001', name: 'Desk Lamp', category: 'Lighting', stock: 7, price: 320.0, status: 'active' },
  { id: 4, sku: 'SKU-2002', name: 'Floor Lamp', category: 'Lighting', stock: 0, price: 780.0, status: 'disabled' },
  { id: 5, sku: 'SKU-3001', name: 'Ceramic Vase', category: 'Home', stock: 61, price: 210.0, status: 'active' },
  { id: 6, sku: 'SKU-3002', name: 'Linen Cushion', category: 'Home', stock: 23, price: 50.0, status: 'active' },
  { id: 7, sku: 'SKU-4001', name: 'Wall Clock', category: 'Decor', stock: 15, price: 260.0, status: 'active' },
  { id: 8, sku: 'SKU-4002', name: 'Storage Box', category: 'Decor', stock: 34, price: 95.0, status: 'active' },
];

const ORDER_STATUSES = ['pending', 'shipped', 'completed', 'reviewing'];

const orders = Array.from({ length: 10 }, (_, i) => {
  const id = i + 1;
  return {
    id,
    orderNo: `AC-2026-${String(id).padStart(4, '0')}`,
    customer: `Demo Customer ${id}`,
    status: ORDER_STATUSES[i % ORDER_STATUSES.length],
    amount: 4860 - i * 120,
    createdAt: `2026-11-${String(20 - i).padStart(2, '0')}`,
  };
});

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function paged(list, url) {
  const rawPage = Number.parseInt(url.searchParams.get('page') || '1', 10);
  const rawSize = Number.parseInt(url.searchParams.get('pageSize') || '10', 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 10;
  const rows = list.slice((page - 1) * pageSize, page * pageSize);
  return {
    data: { page, total: list.length, records: rows.length, rows },
    errcode: 0,
    errmsg: 'ok',
  };
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function serveStatic(res, pathname) {
  const rel = pathname.replace(/^\/+/, '');
  const target = path.resolve(HERE, rel || 'index.html');
  if (!target.startsWith(HERE + path.sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('forbidden');
    return;
  }

  let filePath = target;
  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
  } catch {
    // SPA fallback: unknown paths without an extension serve index.html.
    if (path.extname(rel)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('not found');
      return;
    }
    filePath = path.join(HERE, 'index.html');
  }

  try {
    const data = await fs.readFile(filePath);
    res.writeHead(200, {
      'content-type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'content-length': data.length,
      'cache-control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  }
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${HOST}:${PORT}`);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }

  console.log(`${req.method} ${url.pathname}`);

  try {
    if (req.method === 'GET' && url.pathname === '/api/users') {
      sendJson(res, 200, paged(users, url));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/items') {
      sendJson(res, 200, paged(items, url));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/orders') {
      sendJson(res, 200, paged(orders, url));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      const body = await readBody(req);
      let creds = {};
      try {
        creds = JSON.parse(body || '{}');
      } catch {
        sendJson(res, 400, { data: null, errcode: 1002, errmsg: 'invalid JSON body' });
        return;
      }
      const username = typeof creds.username === 'string' ? creds.username.trim() : '';
      const password = typeof creds.password === 'string' ? creds.password.trim() : '';
      if (!username || !password) {
        sendJson(res, 400, { data: null, errcode: 1001, errmsg: 'username and password are required' });
        return;
      }
      sendJson(res, 200, {
        data: { token: 'demo-token-0001', user: { username }, scope: 'demo' },
        errcode: 0,
        errmsg: 'ok',
      });
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      sendJson(res, 404, { data: null, errcode: 404, errmsg: 'not found' });
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      await serveStatic(res, url.pathname);
      return;
    }

    sendJson(res, 405, { data: null, errcode: 405, errmsg: 'method not allowed' });
  } catch (err) {
    if (!res.headersSent) sendJson(res, 500, { data: null, errcode: 500, errmsg: 'internal error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Acme Inventory Demo listening on http://${HOST}:${PORT}`);
});
