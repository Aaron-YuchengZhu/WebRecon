# 05 — MCP Adapter 接口设计（仅设计，v0.2 不实现）

> **本文是未来接口设计。当前没有 MCP Adapter，也没有任何 MCP 代码。**（`01` / 第一阶段审查已确认）
> 实现时机：v0.3；前提：v0.2 的 Core 数据模型与三棵树稳定、CLI 仍保留可用。
> 设计原则：MCP 是 **Core 的 Adapter**，不是 Core 本身；不把内部 JS 函数逐一暴露成 Tool；Tool 围绕 Agent 的真实任务设计。

---

## 0. 架构位置

```text
        ┌──────────────────────────────────────────┐
Agent ──►│ MCP Adapter (v0.3, 本文设计)             │──► Core (v0.2 稳定)
        │  connect/inspect/scan/status/pages/…     │      CLI Adapter  ← 现有，保留
        └──────────────────────────────────────────┘      Skill        ← 指导 Agent
```

硬性解耦规则：
1. **Core 不 import 任何 MCP 依赖**，也不感知 MCP 存在。
2. MCP Adapter 调用 Core 的公开 Service 层（v0.2 需把 `cli.mjs` 里的 `buildArtifacts` 等逻辑抽成可复用函数；见 `07`）。
3. 返回结构以 Core 的数据模型为准（`02`），不同 Agent 调同一 Tool 得到一致结构。
4.  不由 Adapter 生成业务语义；Adapter 只做参数校验、权限边界、结果映射。

---

## 1. Tool 清单总览与合并建议

任务建议 10 个 Tool，本文评估后建议 **8 个**，合并/删除如下：

| 建议 Tool | 状态 | 合并/调整理由 |
|---|---|---|
| `connect_browser` | 保留，更名 `connect_browser` | 有实际意义：绑定已登录的调试目标 |
| `inspect_targets` | **合并进** `connect_browser` 的返回 | 连接时自然返回 target 列表；无需单独 Tool |
| `start_scan` | 保留 | 长任务入口 |
| `get_scan_status` | 保留 | 异步任务必需 |
| `list_pages` | 保留 | 轻量分页列举 |
| `get_page_detail` | 保留 | 单页详情 + 证据引用 |
| `list_api_calls` | 保留 | 接口元数据查询 |
| `get_site_trees` | 保留 | 一次返回三棵树索引 |
| `get_evidence` | 保留 | 证据查询，支持按实体反查 |
| `export_report` | **推迟到 v0.4** | 报告本质是 Agent 产物，由 Skill 在 Agent 侧写文件；Core 导出原样产物即可，避免 Adapter 承担写作 |

最终 v0.3 Tool 集：`connect_browser`、`start_scan`、`get_scan_status`、`list_pages`、`get_page_detail`、`list_api_calls`、`get_site_trees`、`get_evidence`（8 个）。

---

## 2. 各 Tool 详细设计

约定：所有返回值都含顶层 `{ ok: boolean, schema_version: "0.2", data: {...}, error?: {...} }`；错误不抛裸异常。

### 2.1 `connect_browser`

- **用途**：确认本机调试端口可连，绑定一个已登录的 page target 作为扫描对象。
- **输入**：
  ```jsonc
  { "host": "127.0.0.1", "port": 9222, "url_contains": "http://127.0.0.1:8080" }
  ```
- **返回**：
  ```jsonc
  {
    "ok": true, "schema_version": "0.2",
    "data": {
      "connection_id": "conn_a1b2…",
      "host": "127.0.0.1", "port": 9222,
      "targets": [{ "type": "page", "url": "…", "title": "…", "selected": true }]
    }
  }
  ```
- **错误情况**：端口不可达、无 page target、`url_contains` 无匹配、非回环 host（拒绝）。
- **副作用**：无导航、无登录、无点击；仅持有 WebSocket session。
- **权限边界**：只允许 `127.0.0.1`/`localhost`；不返回 CDP `webSocketDebuggerUrl` 之外的凭据，不读取 Cookie。
- **对应 Core 能力**：`cdp.mjs` 的 `listTargets` / `pickTarget` / `CdpClient.connect`。

### 2.2 `start_scan`

- **用途**：启动一次有界只读扫描，**异步返回 task_id**。
- **输入**：
  ```jsonc
  {
    "connection_id": "conn_a1b2…",
    "allow_origin": "http://127.0.0.1:8080",
    "url": "/#/dashboard",
    "max_pages": 10,
    "max_runtime_ms": 300000,
    "stable_ms": 800,
    "screenshot": false,
    "idempotency_key": "scan-20261127-order-module"
  }
  ```
- **返回（立即，不等待完成）**：
  ```jsonc
  {
    "ok": true, "schema_version": "0.2",
    "data": {
      "task_id": "scan_20261127T080000Z_a1b2",
      "status": "running",
      "created_at": "2026-11-27T08:00:00.000Z",
      "estimated_budget": { "max_pages": 10, "max_runtime_ms": 300000 }
    }
  }
  ```
- **错误情况**：缺少 `allow_origin`、origin 非法、已有同 `idempotency_key` 任务在运行、非法参数（负数/超上限）。
- **副作用**：**有**（导航页面、写本地产物）。这是全部 Tool 中唯一明确有副作用的。
- **权限边界**：默认只读采集；`allow_origin` 强制白名单；`screenshot` 默认 false；不接受任何"点击/填表/触发接口"参数。
- **对应 Core 能力**：`runner.mjs` 的 `Queue` + `runCrawl` + `cli.buildArtifacts`。

#### `task_id` 生成与去重

```text
task_id = "scan_" + UTC(YYYYMMDDTHHmmss) + "_" + randomHex(4)
去重键 = idempotency_key（Agent 提供）或 hash(allow_origin + url + 配置)
规则：相同去重键且状态 ∈ {running, queued} → 返回已有 task_id + status，不启动第二次扫描
```

这直接回答"如何避免 Agent 重复启动扫描任务"：Adapter 维护内存任务表，以 `idempotency_key` 为幂等键；同一连接、同一目标参数的重复调用返回同一 task。

### 2.3 `get_scan_status`

- **用途**：查询扫描进度与结果句柄。
- **输入**：`{ "task_id": "scan_20261127T080000Z_a1b2" }`
- **返回**：
  ```jsonc
  {
    "ok": true, "schema_version": "0.2",
    "data": {
      "task_id": "scan_…",
      "status": "running | completed | failed | cancelled | timed_out",
      "progress": { "pages_done": 4, "pages_total_budget": 10, "elapsed_ms": 42000 },
      "counts": { "pages": 4, "endpoints": 21, "failed": 1 },
      "started_at": "…", "finished_at": null,
      "artifacts": { "out_dir": "./out", "summary": "out/summary.json" },
      "error": null
    }
  }
  ```
- **错误情况**：未知 `task_id`。
- **副作用**：无。
- **权限边界**：只读；不返回原始响应体、Cookie、Token。
- **对应 Core 能力**：扫描运行时状态 + `summary.json` + `queue.json`。

#### 超时、取消、失败

| 情形 | 处理 |
|---|---|
| 超过 `max_runtime_ms` | 状态 `timed_out`，保留已完成页面产物；当前 `runner` 已有 runtime 检查（`runner.mjs:92`） |
| 单页超时 | 记 `failed`，继续下一页（当前行为，`runner.mjs:157-161`） |
| Agent 主动取消 | `cancel_scan`（v0.3 可作为 `get_scan_status` 的 `action:"cancel"` 参数）；写 `out/STOP`，当前页结束后停止（`runner.mjs:93`） |
| 进程崩溃 | 状态 `failed` + error message；产物留在 out 目录，可凭 task_id 重新读取 |
| 任务表丢失（重启） | 返回 `unknown_task`；产物仍可从 out 目录用 `list_pages` 读取 |

### 2.4 `list_pages`

- **用途**：分页列举已采集页面，轻量返回。
- **输入**：
  ```jsonc
  { "scan_id": "scan_…", "status": "observed", "limit": 50, "cursor": null }
  ```
- **返回**：`{ items: [{ page_id, display_id, title, route, risk, status, discovery }], next_cursor: null, total: 8 }`
- **错误情况**：未知 `scan_id`、非法 cursor。
- **副作用**：无。
- **权限边界**：只读；URL 已脱敏；`textSample` 不在列表里返回。
- **对应 Core 能力**：Page 实体索引（Page Tree 节点清单）。

### 2.5 `get_page_detail`

- **用途**：取单页完整结构 + 功能入口 + 关联接口 ID + 证据引用。
- **输入**：`{ "page_id": "pg_2b90…", "include": ["components","functions","api_refs","evidence_refs"] }`
- **返回**：`{ page: <02 §2.6 结构>, functions: [...], api_refs: [...], evidence_refs: [...] }`
- **错误情况**：未知 `page_id`。
- **副作用**：无。
- **权限边界**：只读；视图字段沿用 `02`；不含响应体、不含完整 Cookie。
- **对应 Core 能力**：Page + Function 实体 + `pages/P00X.json` 兼容视图。

### 2.6 `list_api_calls`

- **用途**：查询 API 元数据（不是响应内容）。
- **输入**：
  ```jsonc
  { "method": "POST", "host": "127.0.0.1:8080", "path_contains": "/user", "page_id": null, "limit": 100 }
  ```
- **返回**：`{ items: [<02 §4.4 API 实体>], total: 12, next_cursor: null }`
- **错误情况**：非法过滤条件。
- **副作用**：无。
- **权限边界**：只返回 `method/host/path/query_keys/status/mimeType/durationMs/headers(脱敏)/postDataShape`；**不返回请求体原文、不返回响应体、不返回 Cookie/Token**；扩展请求已过滤。
- **对应 Core 能力**：`apiIndex` + API 实体（`02` §4）。

### 2.7 `get_site_trees`

- **用途**：一次取回三棵树的索引/骨架，供 Agent 规划分析。
- **输入**：`{ "scan_id": "scan_…", "tree": "all | page | function | documentation" }`
- **返回**：`{ page_tree: {...}, function_tree: {...}, documentation_tree: {...} }`（结构见 `03`）
- **错误情况**：未知 `scan_id`。
- **副作用**：无。
- **权限边界**：三棵树只含 ID、标签、关系类型、证据等级；不含截图二进制与原始响应体。
- **对应 Core 能力**：`03` 的三棵树生成逻辑。

### 2.8 `get_evidence`

- **用途**：按 ID 取证据，或按实体反查证据链。
- **输入**：
  ```jsonc
  { "evidence_id": "ev_inf_007" }
  // 或
  { "page_id": "pg_2b90…", "function_id": "fn_9c10…", "api_id": "api_3d77…", "status": "Inferred" }
  ```
- **返回**：`{ items: [<02 §5.5 Evidence 结构>], total: 3 }`
- **错误情况**：无匹配（返回空数组，不是错误）。
- **副作用**：无。
- **权限边界**：截图证据只返回文件路径与元数据，**不内联 PNG 二进制**；不返回原始凭证。
- **对应 Core 能力**：Evidence 实体（`02` §5）+ `04` 的关联链。

---

## 3. 安全边界（全部 Tool 共同遵守）

1. **默认只读采集**：`start_scan` 只导航 + 探针 + 被动网络监听；不点击、不填表、不提交。
2. **危险控件只识别不激活**：A/B/C 分级沿用现有启发式（`01` §1.9）；v0.3 不开放任何"点击/交互"参数。
3. **不主动触发有副作用的业务请求**：不构造 POST/PUT/PATCH/DELETE；只记录观察到的请求元数据。
4. **不泄露凭据**：请求/响应头经 `redactHeaders`；查询经 `maskQuery`；`Authorization/Cookie/Token` 一律 `***`；任何 Tool 不返回原始凭证。
5. **不暴露响应正文**：当前 Core 不采集响应体，Adapter 也不提供字段；未来若采集需单独授权。
6. **允许显式授权后扩展交互**：若未来开放受控交互，必须是独立 Tool（如 `interact_with_approval`）+ 用户确认 + 操作审计，且不在 v0.3 范围内。
7. **回环限制**：`connect_browser` 只接受本机地址。
8. **产物本地化**：所有数据只写本地 `--out`，Adapter 不上传任何外部服务。

---

## 4. 一致性保证（不同 Agent 调同一 Tool）

| 机制 | 说明 |
|---|---|
| 统一信封 | 所有返回 `{ok, schema_version, data, error}` |
| `schema_version` | 与 Core 数据模型版本一致（`0.2`）；Agent 可据此适配 |
| ID 稳定 | `page_id/api_id/evidence_id` 由内容派生，不依赖扫描序号 |
| 时间统一 | 全部 ISO 8601（修 `01` §7 的 epoch/ISO 混用） |
| 脱敏统一 | 所有 Tool 复用同一 `redact` 模块，不各自实现 |
| 证据等级统一 | E1–E4 + L0–L4 + verification_status 三概念分离（`02`/`04`） |

---

## 5. 与 CLI 的关系（不破坏兼容）

- CLI 是 v0.1.1 已有的用户入口，v0.3 **必须继续可用**：`doctor/scan/build/help` 原样保留。
- MCP Adapter 与 CLI 共享同一 Core Service；CLI 调用等价的 `start_scan` 同步版本。
- 两种入口写同一数据模型与同一 out 目录结构；Agent 通过任一入口得到的产物都能被 Skill 读取。
- 若 Agent 通过 MCP `start_scan`，CLI 后续 `build --out <dir>` 应能重渲染其产物。

---

## 6. 未实现项与争议 [尚需确认]

1. `export_report` 推迟到 v0.4：报告由 Agent 在 Skill 指导下写，Adapter 只提供原始产物路径。若用户坚持 MCP 出报告，需先定义"报告模板归属"。
2. `idempotency_key` 是否强制？建议可选；不填时用配置 hash 去重。
3. 任务表是内存还是持久化？建议 v0.3 内存即可（进程重启后靠 out 目录恢复读取）；若要跨重启查询需加 `tasks.json`，属额外复杂度。
4. `cancel_scan` 作为独立 Tool 还是 `get_scan_status` 的参数？本文选参数，减少 Tool 数量；若 Agent 频繁取消再独立。
5. MCP 传输（stdio / HTTP）与鉴权不在本文范围，按宿主环境决定。
