# 02 — 核心数据模型设计（Page / Function / API / Evidence）

> **冻结声明**：本文为设计基线；`08-Decision_Freeze.md` 已冻结最终决策。本文 §5 的 `confidence`/`verification_status` 取值、实体数量以 08 为准（五实体：新增 `Relation`）。
> **本文是未来设计，不是当前实现。** 当前代码只有扁平的 `pages/P00X.json`，没有下列实体、ID 与引用字段。
> 事实依据见 `01-Current_Data_Model.md`；标注 **[复用]** = 现有字段可直接映射，**[新增]** = 当前不存在，**[Agent 填]** = Core 不自动生成，由 Skill 指导 Agent 或人工补充。
> 设计目标：让"看到了什么"能被稳定引用、能互相追溯、能区分观察/推断/核验。

---

## 0. 设计原则

1. **Core 只生成它有证据的字段。** 业务语义、父子关系、功能分类一律不自动坐实，留 `[Agent 填]`。
2. **ID 与序号解耦。** 不再用 `items.length+1` 当身份；身份由规范化 URL 派生，序号只作展示。
3. **三概念分离**（见第 5 节）：`evidence_level`（E1–E4）、`confidence`（仅推断）、`verification_status`（核验状态）是三个独立字段，禁止合并。
4. **冲突不覆盖。** 新证据与旧结论矛盾时并存，用 `conflicts_with` + `active:false` 表达，不新增 status 值。
5. **兼容 v0.1.1。** 新模型对外提供"扁平视图"，继续产出 `pages/P001.json` 与现有五份 Markdown。

---

## 1. 实体总览与关系

```mermaid
erDiagram
    PAGE ||--o{ FUNCTION : exposes
    PAGE ||--o{ API_CALL : triggers
    PAGE ||--o{ EVIDENCE : evidenced_by
    FUNCTION ||--o{ EVIDENCE : evidenced_by
    API ||--o{ API_CALL : instantiated_as
    API ||--o{ EVIDENCE : evidenced_by
    FUNCTION }o--o{ API : "related_to (E3 until verified)"
    PAGE }o--o{ PAGE : "related_to (menu/route/navigation)"
```

```text
Page ──exposes──> Function ──related_to(E3)──> API
  │                  │                          │
  └──evidenced_by────┴──────────────────────────┴──> Evidence
```

关键约束：**Function 与 API 之间默认只是候选关联（推断），除非有交互级证据（例如点击后捕获到该请求）——而当前 Core 不点击，所以 v0.2 中这条边只能是推断。**

---

## 2. Page 实体

### 2.1 字段设计

| 字段 | 类型 | 来源 | 状态 | 说明 |
|---|---|---|---|---|
| `page_id` | string | `sha256(normalized_key).slice(0,12)` | [新增] | `pg_` 前缀；稳定、跨扫描一致 |
| `display_id` | string | 队列序号 | [复用] | `P001`，仅用于人类阅读与旧文档兼容 |
| `url` | string | probe.url | [复用] | 脱敏后的实际访问 URL |
| `route.path` | string | probe.route.path | [复用] | 保留 hash |
| `route.search` | string | probe.route.search | [复用] | 脱敏后查询串 |
| `title` | string | probe.title | [复用] | 脱敏后标题 |
| `menu` | object\|null | menuItems 命中 | [新增] | `{ menu_id, label, path[] }`，见 2.4 |
| `page_type` | string | 结构启发式 | [Agent 填] | `list/detail/form/dashboard/unknown`，不得自动坐实 |
| `parent_pages` | object[] | 关系推断 | [Agent 填] | `{page_id, relation, evidence_level}` |
| `related_pages` | object[] | 关系推断 | [Agent 填] | 同上，`relation` 区分 menu/route/navigation/shared-columns |
| `components` | object | probe 结构 | [复用] | 原 `tables/fields/buttons/links/dialogs/tabs/pagination/headings/textSample` 归入其下 |
| `counts` | object | summarize | [复用] | 保持不变 |
| `risk` | object | summarize | [复用] | A/B/C 启发式，保持不变 |
| `evidence_refs` | string[] | 采集过程 | [新增] | evidence_id 列表 |
| `discovery` | object | Queue + 采集 | [新增] | 见 2.5 |
| `schema_version` | string | 常量 | [新增] | `0.2` |

### 2.2 身份判定：什么算"同一个页面" [新增设计]

当前 `Queue.add()` 用完整 URL 字符串相等（`01` §3.4），导致同一详情模板的不同参数产生多个页面。v0.2 引入两级身份：

```text
normalized_key = origin + pathname + hash_path + (sorted_sensitive_free_query_keys_only?)
```

推荐规则（按优先级，第一条命中即用）：

1. **有 hash 路由**（SPA）：`origin + pathname + hash 中 '?' 之前的部分`。
   - `#/orders/detail?id=1` 与 `#/orders/detail?id=2` → 同一 `page_id`（同模板），查询参数作为该页面的不同"实例"。
2. **无 hash**：`origin + pathname`。查询参数不影响身份。
3. **动态路径**：若多个 URL 的 pathname 仅在数字/UUID 段不同，先归一为占位符 `{id}` 再计算（由 Agent 确认后写入 `route_pattern`，Core 不自动合并数字段，避免误合并真实不同页面）。
4. **同一 URL 不同查询**：不产生新 Page，记录为 `page.instances[]`（[新增]），每个实例保留脱敏后的 query 与发现时间。

> 与当前行为的关键差异：当前把 `?id=1/2/3` 当三页（真实产物 P005/P007/P008）；v0.2 当一页三实例。**兼容视图仍导出三条 `P00X.json`**，避免破坏现有文档。

### 2.3 SPA Hash 与查询参数 [新增设计]

- `route.path` 保留完整 hash（与 `01` §1.1 一致），**不做**文档里曾错误描述的"剥离 hash 去重"。
- `page_key` 用 `hash_path`（hash 中 `?` 之前）计算，与展示用的 `route.path` 分离。
- 敏感查询值继续由 `maskQuery` 处理；`page_key` 只用**键名**参与规范化，不含值。

### 2.4 菜单、路由、实际访问页面的区分 [新增设计]

三者不是一回事，必须分别记录：

| 概念 | 字段 | 含义 | 能否作为业务父子关系 |
|---|---|---|---|
| 菜单 | `page.menu.menu_id` / `path[]` | 从 `menuItems` 观察到的导航项位置 | 否，仅导航组织 |
| 路由 | `route.path` / `route_pattern` | URL 结构 | 否，仅地址结构 |
| 实际访问页面 | `page_id` + `discovery.visited_url` | Core 真正导航并取到结构的页面 | 是（事实来源） |

`page.menu` 为 null 表示该页面**没有菜单入口**（例如从链接发现、直接输入 URL、详情页）。这类页面照样建 Page，不因缺菜单而丢弃。

### 2.5 discovery（发现元数据）[新增]

```json
"discovery": {
  "scan_id": "scan_20261127T080000Z_a1b2",
  "first_seen": "2026-11-27T08:00:01.234Z",
  "last_seen": "2026-11-27T08:03:12.001Z",
  "discovered_via": "menu | link | start_url | unknown",
  "source_url": "http://127.0.0.1:8080/#/dashboard",
  "status": "observed | visit_failed | restricted | needs_review",
  "failure_reason": null
}
```

`status` 对应当前 queue 的 `explored/failed/restricted/needs_review`（`01` §3.3），但**访问失败也生成 Page 记录**（当前失败页无产物，`01` §8.1-7），保证证据链不断。

### 2.6 JSON 示例 [设计示意，字段值取自真实 demo 结构]

```json
{
  "schema_version": "0.2",
  "page_id": "pg_7f3a9c1e0b24",
  "display_id": "P005",
  "url": "http://127.0.0.1:8080/#/orders/detail?id=1",
  "route": { "path": "#/orders/detail?id=1", "search": "", "key": "#/orders/detail" },
  "title": "Acme Inventory Demo",
  "menu": { "menu_id": "menu_orders_detail", "label": "订单详情", "path": ["商品管理 Items", "订单详情"] },
  "page_type": "detail",
  "parent_pages": [{ "page_id": "pg_2b90…", "relation": "navigation", "evidence_level": "E1" }],
  "related_pages": [],
  "components": {
    "tables": [{ "index": 0, "headers": ["行号", "SKU", "商品名称", "数量", "单价", "小计"], "headerRows": 1, "rowCount": 3, "columnCount": 6 }],
    "fields": [], "buttons": [{ "text": "返回", "disabled": false, "inTableRow": false, "risky": false }],
    "links": [], "dialogs": [], "tabs": [], "headings": ["订单详情"], "pagination": false, "textSample": "…"
  },
  "counts": { "tables": 1, "columns": 6, "fields": 0, "buttons": 1, "riskyButtons": 0, "links": 0, "dialogs": 0, "tabs": 0 },
  "risk": { "class": "A", "reasons": [] },
  "instances": [{ "query": "id=1", "first_seen": "2026-11-27T08:01:12.000Z" }],
  "evidence_refs": ["ev_dom_001", "ev_route_001", "ev_shot_005"],
  "discovery": {
    "scan_id": "scan_20261127T080000Z_a1b2",
    "first_seen": "2026-11-27T08:01:12.000Z",
    "last_seen": "2026-11-27T08:03:12.000Z",
    "discovered_via": "link",
    "source_url": "http://127.0.0.1:8080/#/orders",
    "status": "observed",
    "failure_reason": null
  }
}
```

---

## 3. Function 实体

### 3.1 为什么必须独立 [缺口 → 设计]

当前 `buttons[]` 只是文本+类名，没有身份、没有分类、没有结果状态。把按钮直接当"功能"会把 UI 入口误写成业务操作。

### 3.2 字段设计

| 字段 | 类型 | 状态 | 说明 |
|---|---|---|---|
| `function_id` | string | [新增] | `fn_` 前缀，由 `page_id + normalized_label + DOM 位置` 派生 |
| `page_id` | string | [新增] | 所属页面 |
| `function_name` | string | [复用+Agent 填] | 初值取按钮/字段文本，Agent 可改名为业务名 |
| `function_type` | string | [Agent 填] | `search/filter/view_detail/create/edit/delete/import/export/approve/other`，**初值 `unknown`**，由 Skill 按文本 + 上下文分类并标 E3 |
| `ui_elements` | object[] | [复用] | 关联到 `components.buttons/fields/dialogs` 的索引或 DOM 指纹 |
| `related_apis` | object[] | [新增] | `{api_id, relation, evidence_level, evidence_refs}` |
| `evidence_refs` | string[] | [新增] | — |
| `observation` | object | [新增] | 见 3.3 |
| `verification_status` | enum | [新增/Agent 填] | 见第 5 节 |

### 3.3 四级观察状态（严格区分）[新增]

这是本节最重要的设计：**"页面有删除按钮"不等于"后端执行了删除"**。

```json
"observation": {
  "ui_entry": { "observed": true, "evidence_level": "E1", "note": "按钮文本=删除，位于表格行内" },
  "interaction": { "observed": false, "evidence_level": "E4", "note": "Core 不点击，未观察点击后行为" },
  "api_link": { "observed": false, "candidates": [], "evidence_level": "E4", "note": "同页出现请求不构成因果" },
  "business_result": { "observed": false, "evidence_level": "E4", "note": "未验证后端是否执行删除" }
}
```

- `ui_entry`：Core 可直接生成（来自 probe）。
- 其余三项：Core 一律写 `observed:false` / `E4`；只有 Agent 拿到额外 E2 证据（授权的代码、接口文档、日志、人工确认）或未来允许受控交互时才能升级。

### 3.4 JSON 示例 [设计示意]

```json
{
  "schema_version": "0.2",
  "function_id": "fn_9c10ad…",
  "page_id": "pg_2b90…",
  "function_name": "删除用户",
  "function_type": "unknown",
  "ui_elements": [{ "kind": "button", "index": 7, "text": "删除", "in_table_row": true, "disabled": false }],
  "related_apis": [{ "api_id": "api_3d77…", "relation": "co_occurrence", "evidence_level": "E3", "evidence_refs": ["ev_net_014"] }],
  "evidence_refs": ["ev_dom_031", "ev_shot_002"],
  "observation": {
    "ui_entry": { "observed": true, "evidence_level": "E1" },
    "interaction": { "observed": false, "evidence_level": "E4" },
    "api_link": { "observed": false, "candidates": ["api_3d77…"], "evidence_level": "E3" },
    "business_result": { "observed": false, "evidence_level": "E4" }
  },
  "verification_status": "auto_observed"
}
```

`verification_status = auto_observed` 只表示**UI 入口被观察到**，不代表删除被执行。

---

## 4. API 实体

### 4.1 字段设计

| 字段 | 类型 | 状态 | 说明 |
|---|---|---|---|
| `api_id` | string | [新增] | `api_` 前缀 = `sha256(method + host + normalized_path)` |
| `method` | string | [复用] | — |
| `url` | string | [复用] | 脱敏后完整 URL（首见样本） |
| `host` | string | [复用/新增拆分] | 从 `url` 拆分；**按 host 区分本站与第三方** |
| `path` | string | [复用] | `pathname`；动态段归一为 `{id}` 需 Agent 确认后写入 `path_pattern` |
| `path_pattern` | string | [Agent 填] | 动态路径模板 |
| `request_metadata` | object | [复用] | `headers`(已脱敏)、`postDataShape`(可选)、`query_keys` |
| `response_metadata` | object | [复用] | **仅实际采集到的**：`status`、`statuses[]`、`mimeType`、`responseHeaders`(脱敏)、`durationMs`、`failed` |
| `response_body` | — | [禁止] | 当前不采集，字段不设；不得伪造 |
| `related_pages` | object[] | [新增] | `{page_id, first_seen, last_seen, evidence_refs}` |
| `related_functions` | object[] | [新增/Agent 填] | 默认 `relation:co_occurrence, E3` |
| `evidence_refs` | string[] | [新增] | — |
| `first_seen` / `last_seen` | string | [新增] | 跨扫描时间；`"at"` 由毫秒整数统一转 ISO（见 4.3） |
| `call_count` | number | [复用] | 对应 `apiIndex.calls` |

### 4.2 关键场景处理 [新增设计]

| 场景 | 处理 |
|---|---|
| 同一 API 被多页调用 | 一个 API 实体，`related_pages[]` 多条，各自带首次/末次时间 |
| 同一 URL 不同 Method | `api_id` 含 method → 两个实体 |
| 查询参数变化 | 只记录 `query_keys`（键名），值由 `maskQuery` 脱敏且不参与身份 |
| 动态 URL 路径 | 先用原始 path 建独立实体；Agent 确认为同一模板后写 `path_pattern` 并标 `E3`，不自动合并 |
| 第三方 API | `host !== allowOrigin host` → `origin_class: third_party`，默认不参与业务推断 |
| 浏览器扩展请求 | `chrome-extension://` / `host` 为空 → 采集时过滤，不建 API 实体（修 `01` §8.2 噪声） |
| 敏感信息 | URL 查询、请求头、响应头沿用现有脱敏；`postDataShape` 只有键名与类型 |

### 4.3 时间统一 [新增]

当前 `network.at` 是毫秒整数（`01` §7）。v0.2 统一为 ISO 字符串，并在兼容视图保留 `at` 原值避免破坏现有文档。

### 4.4 JSON 示例 [设计示意]

```json
{
  "schema_version": "0.2",
  "api_id": "api_3d77b1…",
  "method": "GET",
  "url": "http://127.0.0.1:8080/api/system/user/list?pageNum=1&pageSize=10",
  "host": "127.0.0.1:8080",
  "path": "/api/system/user/list",
  "path_pattern": null,
  "origin_class": "same_origin",
  "request_metadata": {
    "headers": { "accept": "application/json" },
    "postDataShape": null,
    "query_keys": ["pageNum", "pageSize"]
  },
  "response_metadata": {
    "statuses": [200], "mimeType": "application/json",
    "responseHeaders": { "content-type": "application/json" },
    "durationMs": 42, "failed": null
  },
  "related_pages": [{ "page_id": "pg_2b90…", "first_seen": "2026-11-27T08:02:10.100Z", "last_seen": "2026-11-27T08:02:10.142Z" }],
  "related_functions": [{ "function_id": "fn_9c10…", "relation": "co_occurrence", "evidence_level": "E3" }],
  "evidence_refs": ["ev_net_014"],
  "first_seen": "2026-11-27T08:02:10.100Z",
  "last_seen": "2026-11-27T08:04:55.900Z",
  "call_count": 3
}
```

> 示例中的 `/api/system/user/list` 为**结构示意**，取自 RuoYi 类系统的常见命名习惯，不代表 WebRecon 已采集过该系统；真实字段名以实际产物为准。

---

## 5. Evidence 实体与三概念分离

### 5.1 三个独立字段（禁止合并）[新增]

| 概念 | 字段 | 取值 | 回答的问题 |
|---|---|---|---|
| **A. Evidence Level** | `evidence_level` | `E1/E2/E3/E4` | 证据来自哪里、多直接（来源维度） |
| **B. Confidence** | `confidence` | `unknown/low/medium/high` | 推断有多可信（仅 E3 使用；事实与 E4 为 `unknown`） |
| **C. Verification Status** | `verification_status` | `auto_observed/auto_inferred/pending_review/human_confirmed/human_rejected` | 核验到什么程度（核验维度） |

E1–E4 定义（沿用 Skill 第 9 节，不另造）：
- **E1** 浏览器事实：pages/docs 中直接观察到的结构、按钮、菜单、请求路径。
- **E2** 后端事实：授权范围内可核验的代码、接口文档、日志、DB 或管理员确认；必须记录 `source`。
- **E3** 推测：基于多个 E1 或命名相似性；必须写 `basis` 与 `verification_plan`。
- **E4** 无证据：写"未知"，不得补全。

规则（冻结，见 `08` §4）：
- `confidence` 是**枚举**，不是概率：E1/E2 事实用 `unknown`（事实不需要打分），E4 用 `unknown`，仅 E3 用 `low/medium/high`，且必须同时有 `basis`、`verification_plan` 和至少一个 `evidence_id`。
- `verification_status`：Core 采集 = `auto_observed`；推断 = `auto_inferred`；需人工看 = `pending_review`；人工认可 = `human_confirmed`；人工否定 = `human_rejected`。后两者必须伴随 `verified_by` 与 `verified_at`。
- 冲突不通过 status 表达：用 `conflicts_with` + `active:false` + 人工 `supersedes`，旧证据保留。
- 不要把 `confidence: high` 写成 `human_confirmed`；不要把 E1 事实填 `confidence: high`。

### 5.2 字段设计

| 字段 | 类型 | 状态 | 说明 |
|---|---|---|---|
| `evidence_id` | string | [新增] | `ev_` 前缀；如 `ev_dom_<page>_<n>` |
| `evidence_type` | enum | [新增] | `DOM/Route/Menu/Network/Screenshot/Manual Confirmation` |
| `source` | string | [复用/新增] | 产物文件路径或 CDP 事件名；E2 必填外部来源 |
| `page_id` | string | [新增] | 关联页面 |
| `api_id` | string\|null | [新增] | 关联接口（可选） |
| `timestamp` | string | [新增] | ISO；统一时间格式 |
| `observation` | string | [复用] | 观察到的内容，脱敏后 |
| `capture_method` | string | [新增] | `Runtime.evaluate / Network.requestWillBeSent / Page.captureScreenshot / human` |
| `evidence_level` | enum | [新增] | E1–E4 |
| `confidence` | enum(`unknown\|low\|medium\|high`) | [新增] | 仅 E3 使用；事实与 E4 为 `unknown` |
| `verification_status` | enum | [新增] | `auto_observed/auto_inferred/pending_review/human_confirmed/human_rejected` 之一 |
| `related_entities` | object[] | [新增] | `[{entity_type, entity_id, relation}]` |
| `basis` / `verification_plan` | string | [Agent 填] | E3 必填 |
| `verified_by` / `verified_at` | string | [人工填] | `human_confirmed` / `human_rejected` 必填 |
| `supersedes` | string\|null | [新增] | 被本条替代的 evidence_id（需人工确认） |
| `conflicts_with` | string[] | [新增] | 冲突证据 id，**不覆盖、并存** |

### 5.3 五个 verification_status 的语义（冻结）

| 状态 | 含义 | 典型 evidence_level |
|---|---|---|
| `auto_observed` | Core 自动采集观察到并记录 | E1 |
| `auto_inferred` | 自动推断，未核验 | E3 |
| `pending_review` | 待人工核验 | E1/E2/E3 |
| `human_confirmed` | 人工确认（含来源与核验人） | E1/E2/E3 |
| `human_rejected` | 人工否定 | 任意 |

> 冲突**不是** status 值：用 `conflicts_with` + `active:false` + `supersedes` 表达（见 `08` §4.2）。未观察到写 E4 + "未观察到 X"，不写"X 不存在"。

### 5.4 冲突证据如何保留 [新增]

```text
1. 新证据入库，不修改旧证据的 observation / evidence_level。
2. 若二者 related_entities 重叠且结论互斥 → 双向写入 conflicts_with。
3. 涉及的实体进入冲突集（用 `conflicts_with` + `active:false`），不新增 status 值。
4. 旧条目标记 active:false（保留、不删除），新条目 active:true。
5. Agent 报告必须同时呈现两条，并写清分歧点与建议核验方式。
6. 只有人工核验后才能写 supersedes 并关闭冲突。
```

### 5.5 JSON 示例 [设计示意]

```json
{
  "schema_version": "0.2",
  "evidence_id": "ev_net_014",
  "evidence_type": "Network",
  "source": "out/pages/P002.json.network[3]",
  "page_id": "pg_2b90…",
  "api_id": "api_3d77…",
  "timestamp": "2026-11-27T08:02:10.142Z",
  "observation": "GET /api/system/user/list → 200, application/json, 42ms",
  "capture_method": "Network.responseReceived",
  "evidence_level": "E1",
  "confidence": "unknown",
  "verification_status": "auto_observed",
  "related_entities": [{ "entity_type": "api", "entity_id": "api_3d77…", "relation": "observed_call" }],
  "active": true,
  "conflicts_with": [],
  "supersedes": null
}
```

推断示例：

```json
{
  "evidence_id": "ev_inf_007",
  "evidence_type": "DOM",
  "source": "out/pages/P002.json.buttons[7]",
  "page_id": "pg_2b90…",
  "api_id": null,
  "timestamp": "2026-11-27T08:05:00.000Z",
  "observation": "按钮文本“删除”可能触发用户删除接口",
  "capture_method": "agent_inference",
  "evidence_level": "E3",
  "confidence": "low",
  "verification_status": "auto_inferred",
  "basis": "按钮文本命中 DANGEROUS_LABELS，且同页出现 /api/system/user/delete",
  "verification_plan": "需人工在测试环境点击一次并抓取网络，或查后端权限标识",
  "related_entities": [
    { "entity_type": "function", "entity_id": "fn_9c10…", "relation": "supports" },
    { "entity_type": "api", "entity_id": "api_9e22…", "relation": "candidate" }
  ]
}
```

---

## 6. 实体关系写入规则汇总

| 关系 | 谁生成 | 默认证据等级 | 升级条件 |
|---|---|---|---|
| Page → Function（ui_entry） | Core | E1 | 无需升级 |
| Function → API | Agent | E3 | 需交互级证据或 E2 来源 |
| Page → API（observed_call） | Core | E1 | 无需升级 |
| Page → Page（menu） | Core | E1 | 仅导航组织，不表业务 |
| Page → Page（shared columns） | Core | E3 | 不得自动升级为"同源" |
| Page → Page（business parent） | Agent | E3 | 需 E2 或人工确认 |
| 任意结论 → `human_confirmed` | 人工 | — | 必须填 `verified_by` / `verified_at` |

---

## 7. 与 v0.1.1 的兼容映射

| v0.1.1 字段 | v0.2 落点 |
|---|---|
| `pages/P001.json` 顶层结构 | Page.components + counts + risk，兼容视图保留原扁平输出 |
| `itemId: P001` | `display_id`；`page_id` 另算 |
| `network[]` | API 实体 + `related_pages` + Network Evidence |
| `risk.class/reasons` | 原样保留，不参与业务语义推断 |
| `screenshot` | Screenshot Evidence + 文件路径 |
| `Evidence_Log.md` 的 `EV-P001` | 升级为真实 Evidence 记录；旧文件由兼容渲染保留 |
| `System_Tree.md` 菜单树 | Page.menu + Menu Evidence；关系提示降级为 E3 候选 |
| `queue.json.status` | `discovery.status` 映射；文件本身保留供人工重试 |

---

## 8. 未解决的设计争议 [尚需确认]

1. `page_type` 与 `function_type` 的自动分类是否会引入误判？建议 v0.2 一律写 `unknown`，由 Agent 填。
2. 动态路径归一（`{id}`）由 Core 自动还是 Agent 确认后写入？本文倾向后者，代价是需要一次人工确认。
3. ~~`confidence` 用数值还是枚举？~~ **已冻结**：枚举 `unknown/low/medium/high`，不用未经校准的数值概率（见 `08` §1.3/§4）。
4. 历史产物的 `P001` 与新的 `page_id` 如何长期共存？本文用 `display_id`，但多扫描合并时 `display_id` 会冲突，需要扫描级命名空间（见 `07` §扫描 ID）。
