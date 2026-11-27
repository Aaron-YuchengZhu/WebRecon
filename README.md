# web-recon

An agent-assisted toolkit for **reverse engineering existing web applications**.

Discover pages, routes, UI components, interactions, and API metadata through browser automation. Generate structured inventories, evidence-backed architecture maps, business workflow diagrams, and documentation to help developers and AI agents understand existing web systems.

Built for **controlled, read-only exploration** with extensible browser backends and reusable agent skills.

---

## Why

Most web applications that people need to maintain have no reliable documentation.
Reading code is not always possible (bundled builds, legacy vendors, no repository access).
What *is* available is the running application itself.

`web-recon` walks the app the way a careful auditor would: it reads structure, records
request metadata, and writes everything down — without ever pressing a button that changes data.

## What it does

| Capability | Output |
|---|---|
| Page & route discovery | `pages/*.json`, page inventory |
| UI structure extraction | tables, columns, form fields, buttons, dialogs per page |
| Menu discovery | nested menu tree (Mermaid) |
| SPA route detection | hash / history routes recorded per page |
| Network metadata capture | method, path, status, timing — **never bodies** |
| API indexing | deduplicated endpoint list |
| Bounded crawling | max pages / max runtime / retry / stop flag |
| Risk classification | A (read-only), B (low risk), C (write actions present) |
| Evidence logging | E1–E4 levels, unknown items kept explicit |
| Markdown + Mermaid export | system tree, page inventory, API inventory, coverage |
| Agent skills | `skills/web-recon`, `skills/business-flow-analysis` |

## Architecture

```text
src/
├── core/        config, redaction, safety rules, fs helpers
├── browser/     CDP client (default backend, zero dependencies)
├── inspector/   in-page structural probe + summarizer + risk grading
├── discovery/   menu extraction, tree building, Mermaid rendering
├── network/     passive request/response metadata collector, API index
├── crawler/     bounded queue runner (resume, retry, stop)
├── export/      Markdown + Mermaid renderers
└── cli.mjs      doctor / scan / build
```

Data flow:

```text
Chrome/Edge (CDP) → probe (DOM only) → summarize (structure + risk)
                  ↘ network metadata → api index
                                       → Markdown / JSON / Mermaid
```

Browser backends are pluggable: CDP is the default and only implemented backend.
MCP and Playwright adapters are intentionally left as extension points.

## Requirements

- Node.js **18+** (ESM, built-in `fetch`, `node:test`; no runtime dependencies)
- A Chromium-based browser started with a debugging port

## Quick start

```bash
# 1. start a browser with a debugging port (separate profile!)
chrome --remote-debugging-port=9222 --user-data-dir=/tmp/web-recon-profile

# 2. check connectivity
node src/cli.mjs doctor --port 9222

# 3. explore an app you are authorised to analyse
node src/cli.mjs scan \
  --allow-origin http://127.0.0.1:8080 \
  --url "/#/dashboard" \
  --max-pages 10 \
  --out ./out

# 4. regenerate documents from captured data
node src/cli.mjs build --out ./out
```

Typical output:

```text
out/
├── queue.json                 resumable exploration queue
├── events.jsonl               append-only event log
├── pages/P001.json            per-page structure + network metadata
├── docs/P001.md               per-page inventory
├── docs/System_Tree.md        menu tree + page table + relationship hints
├── docs/API_Inventory.md      endpoint index
├── docs/Coverage_Report.md    what was explored vs skipped
└── docs/Evidence_Log.md       E1 claims with sources
```

## Try it on the demo

```bash
node examples/demo-app/serve.mjs      # http://127.0.0.1:8080
node src/cli.mjs scan --allow-origin http://127.0.0.1:8080 --url "/#/dashboard" --max-pages 6 --out ./out
```

The demo is a fictional single-page app (users, items, orders, settings) with fake data only.
A captured example lives in [`examples/sample-output/`](examples/sample-output/).

## Safety boundary

Read-only means: navigation, DOM/text reading, and passive request metadata capture.
It does **not** mean the tool cannot cause side effects — a page may issue writes on load,
and a human may still click something. See [docs/Safety.md](docs/Safety.md).

Enforced by default:

- **Origin allow-list** — any navigation outside it is refused
- **Page budget and runtime budget** — exploration always terminates
- **STOP flag** — create `out/STOP` to halt the next iteration
- **Dangerous controls are never activated** — labels such as create/edit/delete/approve/import/upload are detected and reported, not clicked
- **Risk C pages are skipped** unless explicitly approved
- **Response bodies are not stored**; query values and sensitive headers are masked
- **No credential handling** — the tool never logs in, never stores cookies or tokens

## Agent skills

| Skill | Use when |
|---|---|
| `skills/web-recon/SKILL.md` | Discovering pages/routes, capturing structure, exporting inventories |
| `skills/business-flow-analysis/SKILL.md` | Reconstructing workflows from captured evidence, keeping unknown items explicit |

Both skills require the same discipline: separate **facts** (E1/E2) from **inference** (E3) and
**unknown** (E4); never upgrade a hypothesis into a confirmed rule.

## Extending

- Add a browser backend: implement `connect`, `navigate`, `evaluate`, `on` in a new module under `src/browser/`.
- Add an exporter: write a renderer in `src/export/` and register it in `src/cli.mjs build`.
- Add a safety rule: extend `DANGEROUS_LABELS` in `src/core/redact.mjs`.

## Project layout

```text
web-recon/
├── src/            tool implementation
├── skills/         agent skill definitions
├── templates/      generic document templates
├── examples/
│   ├── demo-app/   fictional demo application
│   └── sample-output/
├── docs/           architecture, getting started, safety, agent integration
└── tests/          node:test unit tests
```

## Documentation

- [Getting Started](docs/Getting_Started.md)
- [Architecture](docs/Architecture.md)
- [Safety](docs/Safety.md)
- [Agent Integration](docs/Agent_Integration.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).
Handoff notes and remaining roadmap items: [HANDOFF.md](HANDOFF.md).

## License

MIT — see [LICENSE](LICENSE). Third-party notices, if any, are listed in the same file.

## Scope notes

This project contains **no application-specific business logic**. Everything it knows about a
target system is discovered at runtime and stored as evidence with an explicit confidence level.
