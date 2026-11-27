---
name: web-recon
description: Discover pages, routes, UI structure, and API metadata of a web application through controlled read-only browser exploration, then export inventories in Markdown and Mermaid. Use when asked to inventory or map an unfamiliar web app, to document existing screens, or to produce a page/API catalogue from a running system.
---

# WebRecon Skill

## When to use

- "Map this web app", "list its pages and menus", "what APIs does it call"
- Produce a page inventory, API inventory, or system tree for an undocumented system
- Prepare structured input for a later business-flow analysis

Do **not** use for: writing application code, penetration testing beyond authorised scope,
or extracting personal data.

## Preconditions

1. The target is **authorised** for analysis (owner approval, test/staging preferred).
2. A Chromium browser is running with `--remote-debugging-port=9222` and a separate profile.
3. `node --version` ≥ 18.

## Procedure

### Step 1 — Verify the browser

```bash
node src/cli.mjs doctor --port 9222
```

Expect the target list to include the page you intend to analyse. If empty, the browser was
started without a debugging port, or the profile is locked.

### Step 2 — Start a bounded scan

```bash
node src/cli.mjs scan \
  --allow-origin http://127.0.0.1:8080 \
  --url "/#/dashboard" \
  --max-pages 10 \
  --max-runtime-ms 300000 \
  --out ./out
```

Rules:

- `--allow-origin` is mandatory; navigation outside it is refused.
- Keep `--max-pages` small (≤ 10) per run; re-run the same command to resume the queue.
- Never add flags that would enable interaction; the tool has no click command by design.

### Step 3 — Inspect results

Read `out/docs/System_Tree.md` first (menu tree + page table), then `API_Inventory.md`,
then per-page `docs/P00x.md`.

### Step 4 — Record evidence, not conclusions

Each page JSON is **structure only**. When reporting to a user, label statements as:

- `E1` — directly observed (page structure, request path)
- `E2` — verified in backend code/logs/database (rare; requires separate access)
- `E3` — inference from several E1 facts
- `E4` — no evidence; state explicitly as unknown

Never present `E3` as fact. Never describe a button as "the approval step" merely because
its label says approve.

## Handling risky pages

The summarizer grades pages:

| Grade | Meaning | Action |
|---|---|---|
| A | No write-like controls | Scan normally |
| B | 1–3 write-like controls | Structure capture only; do not interact |
| C | Many write-like controls | Skip (`restricted`); ask the owner for approval or use a test environment |

## Stop and resume

- Create `out/STOP` to halt after the current page.
- Re-running the same command resumes `out/queue.json` (queued/failed items first).
- `out/events.jsonl` is append-only; do not rewrite it.

## Output contract

| File | Content |
|---|---|
| `out/pages/*.json` | per-page structure + network metadata |
| `out/docs/P00x.md` | page inventory (tables, fields, buttons, dialogs) |
| `out/docs/System_Tree.md` | menu tree (Mermaid), page table, relationship hints |
| `out/docs/API_Inventory.md` | deduplicated endpoints (metadata only) |
| `out/docs/Coverage_Report.md` | explored vs skipped |
| `out/docs/Evidence_Log.md` | E1 claims and their sources |

## Failure handling

| Symptom | Cause | Fix |
|---|---|---|
| `no debuggable page target` | browser not started with port | restart with `--remote-debugging-port` |
| `blocked by allow-origin` | URL outside allow-list | add the correct origin, or skip |
| Empty tables on an SPA | page still loading | raise `--stable-ms` |
| Repeated `failed` | page requires auth | navigate manually once, then resume |

## Do not

- Do not attempt to log in, enter credentials, or bypass authentication.
- Do not click controls to "see what happens".
- Do not store response bodies or cookies.
- Do not send captured data to third-party services.
