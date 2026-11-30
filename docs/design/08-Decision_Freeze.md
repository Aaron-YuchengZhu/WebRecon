# 08 — 架构决策冻结与实施准备（v0.2 权威决策）

> **状态：已冻结。** 本文是 v0.2 的最终决策来源。当 `01`–`07` 与本文冲突时，**以本文为准**；被取代的表述已在 §13 列出并同步修正。
> 本阶段未修改任何代码、配置、测试或业务文件；未新增 MCP Server；未提交。
> 标注体系：**[事实]** = 当前代码可直接验证；**[新增设计]** = 冻结的新决定，尚未实现；**[尚未验证假设]** = 需部署或实施后确认。

---

## 0. 冻结总表（五项争议）

| # | 争议 | 最终决策 | 类型 |
|---|---|---|---|
| 1 | V1/V2 兼容 | V1 为默认行为；V2 由 `--schema-version v2` 显式启用；**不默认双写**；V2 产物写独立目录；提供 V1 兼容读取与独立迁移脚本 | [新增设计] + [事实：V1 路径] |
| 2 | ID 设计 | 五类 ID（`page_id`/`function_id`/`api_id`/`evidence_id`/`relation_id`）全部由稳定身份派生，不依赖队列序号；`page_id` 是实体字段，绝不当作 URL 查询参数传递 | [新增设计] |
| 3 | Evidence Model | `evidence_level` (E1–E4) / `confidence` (`unknown|low|medium|high`) / `verification_status` (自动采集→人工确认/否定) 三字段独立；冲突并存；自动推断 ≤ L2 | [新增设计] |
| 4 | Schema 校验 | 新数据写入严格校验；旧数据读取兼容；全部数据带 `schema_version`；未知字段保留不丢；不引入大型依赖 | [新增设计] |
| 5 | RuoYi 测试环境 | 隔离本地目录 + 独立浏览器 profile + 独立 out；不碰企业系统/数据；不污染 WebRecon 依赖；先验证部署成功再制定采集计划 | [新增设计] + [事实：仓库信息] |

---

## 1. 五项争议的最终决策及理由

### 1.1 V1 与 V2 产物兼容 [新增设计（基于代码核实）]

**代码核实结果 [事实]**：
- `cli.mjs:45-66` 的 `buildArtifacts(out)` 读取 `out/pages/*.json`，写 `out/docs/P00X.md` + 五份汇总 Markdown + `summary.json`。
- `runner.mjs:131` 写 `out/pages/P001.json`，结构为 `{ itemId, ...summary, network, screenshot }`。
- `config.mjs:DEFAULTS` 无版本开关；`loadConfig` 已有字符串参数组（`host/out/allowOrigin/url`），新增一个字符串项属低风险。
- 现有用户与 Skill（`SKILL.md` §5/§6）依赖上述路径与字段名。

**决策**：
1. **V1 是默认且唯一未显式启用时的行为**。不加参数时，`scan`/`build` 的输出与字段名与现在逐字一致。
2. **V2 显式启用**：新增 `--schema-version v2`（默认 `v1`）。仅当显式指定 v2 时，Core 写 V2 实体到 `out/v2/`（`pages/`、`functions/`、`apis/`、`evidence/`、`trees/`、`manifest.json`）。
3. **不默认双写**。v2 模式不自动覆盖或重写 `out/pages/P00X.json` 与 `out/docs/*.md`；V1 产物保持原样。
4. **兼容读取**：V2 读取器遇到无 `schema_version` 的 JSON 一律按 `v1.0` 解释；能把 V1 的 `pages/P00X.json` 映射成 V2 Page 实体（`page_id` 从 `url` 现场派生，`display_id=P00X`）。
5. **迁移脚本独立**：`scripts/migrate-v1-v2.mjs`（未来实现）只读原目录、写新目录、不覆盖，且需人工复核。
6. CLI 命令、参数名、现有文件位置一律不删不改。

**理由**：不破坏已验证能力；V2 的复杂度只对主动选择的用户生效；显式启用让"产物版本"成为可审计的决定。

### 1.2 ID 设计 [新增设计]

**冻结规则**（详见 §3）：五类 ID 由稳定身份派生，**不使用队列序号 `P00X`**；`P00X` 降级为 `display_id`，仅供人阅读。
**特别声明**：`page_id` 是 Page 实体的主键字段，**不得作为 URL 查询参数传递**，也不得出现在 hash/query 中参与身份计算；跨工具引用一律通过实体字段或 Tool 入参传递。

### 1.3 Evidence Model [新增设计]

- `evidence_level`：`E1`（浏览器事实）/`E2`（后端事实，需可核验来源）/`E3`（推断）/`E4`（无证据）。
- `confidence`：**枚举** `unknown | low | medium | high`，**不使用未经校准的数值概率**。E1/E2 事实与 E4 一律 `unknown`；仅 E3 可为 `low/medium/high`，且必须有 `basis` 与 `verification_plan`。
- `verification_status`：`auto_observed`（自动采集观察）/ `auto_inferred`（自动推断）/ `pending_review`（待核验）/ `human_confirmed`（人工确认）/ `human_rejected`（人工否定）。
- 冲突不覆盖：并存 + `conflicts_with` + `active:false` + 人工 `supersedes`；不新增 status 值来表达冲突。
- 同页共现 ≠ 因果：默认关联为 `co_occurrence`/L1/L2；只有人工确认可达 L4。
- 自动推断最高 L2（L3/L4 需额外证据，Core 不产生）。
- **未观察到 ≠ 不存在**：E4 只能写"未观察到 X"，禁止写成"X 不存在"。

### 1.4 Schema 校验 [新增设计]

- 写入路径：V2 实体写入时按 `schemas/*.schema.json` **严格校验**（必填字段、枚举、类型、ID 格式），失败即拒绝写入并记录错误。
- 读取路径：V1/旧 V2 产物读取时**兼容处理**——未知 `schema_version` 走尽力解析；未知字段**保留到 `_unknown` 字段**而不丢弃，不因未知字段报错。
- 所有实体、树、文档 frontmatter 均带 `schema_version`（当前 `0.2`）。
- 升级规则：minor 变更（加可选字段）向后兼容；major 变更需迁移脚本与新版本号。
- **不引入大型依赖**：用 Node 内置能力 + 自研轻量校验器（`src/core/validate.mjs`，约百行级），不引入 Ajv 等第三方库。

### 1.5 RuoYi-Vue3 测试环境 [新增设计（仓库信息为事实）]

- 隔离：独立目录（如 `F:/WorkSpace/web-recon-validation/ruoyi/`）+ 独立浏览器 profile + 调试端口 `9333` + 独立 `out-ruoyi/`。
- 不修改 `web-recon/package.json`、不向其安装依赖；RuoYi 前端依赖装在其自身目录。
- 只用本地回环 `127.0.0.1` + 官方虚构 seed 数据；**不扫描 `vue.ruoyi.vip` 公共演示站**。
- 先验证部署成功（前端可访问 + 后端接口可用 + 登录成功），再制定采集计划；部署失败则如实记录并暂停。
- 代码版本：以 RuoYi-Vue3 README 标注的 **v3.9.2** 为起点 [事实]；精确 commit/tag 在部署时锁定并记录 [尚未验证假设]。

---

## 2. 完整实体模型与 JSON 示例 [新增设计]

五个实体：`Page`、`Function`、`API`、`Evidence`、`Relation`。以下示例字段均为冻结设计，值取自真实 demo 结构做示意。

### 2.1 Page

```jsonc
{
  "schema_version": "0.2",
  "page_id": "pg_7f3a9c1e0b24",        // 实体主键，内容派生，非查询参数
  "display_id": "P005",                // 兼容展示号，不参与身份
  "url": "http://127.0.0.1:8080/#/orders/detail?id=1", // 脱敏后
  "route": { "path": "#/orders/detail?id=1", "hash_path": "#/orders/detail", "search": "" },
  "title": "订单详情",
  "menu": { "menu_id": "menu_orders_detail", "label": "订单详情", "path": ["商品管理 Items", "订单详情"] },
  "page_type": "unknown",              // Core 初值 unknown；有证据才可分类
  "components": { "tables": [], "fields": [], "buttons": [], "links": [], "dialogs": [], "tabs": [], "pagination": false, "headings": [], "textSample": "" },
  "counts": { "tables": 1, "columns": 6, "fields": 0, "buttons": 1, "riskyButtons": 0, "links": 0, "dialogs": 0, "tabs": 0 },
  "risk": { "class": "A", "reasons": [] },  // 沿用 V1 启发式，不参与业务语义
  "instances": [{ "query_keys": ["id"], "query": "id=***", "first_seen": "2026-11-27T08:01:12.000Z" }],
  "evidence_refs": ["ev_a1b2c3d4e5f6"],
  "discovery": {
    "scan_id": "scan_20261127T080000Z_a1b2",
    "first_seen": "2026-11-27T08:01:12.000Z",
    "last_seen": "2026-11-27T08:03:12.000Z",
    "discovered_via": "link",
    "source_url": "http://127.0.0.1:8080/#/orders",
    "status": "observed | visit_failed | restricted | needs_review",
    "failure_reason": null
  }
}
```

### 2.2 Function

```jsonc
{
  "schema_version": "0.2",
  "function_id": "fn_9c10ad3e7b24",
  "page_id": "pg_2b90c1d4e5f6",
  "function_name": "删除用户",
  "function_type": "unknown",          // Core 初值；分类需证据
  "ui_elements": [{ "kind": "button", "dom_index": 7, "text": "删除", "in_table_row": true, "disabled": false }],
  "related_apis": [{ "relation_id": "rel_1f2e3d4c5b6a", "api_id": "api_3d77b1a2c4e6" }],
  "evidence_refs": ["ev_dd1122334455"],
  "observation": {
    "ui_entry": { "observed": true, "evidence_level": "E1", "evidence_id": "ev_dd1122334455" },
    "interaction": { "observed": false, "evidence_level": "E4", "evidence_id": null },
    "api_link": { "observed": false, "level": "L1", "evidence_level": "E3" },
    "business_result": { "observed": false, "evidence_level": "E4", "evidence_id": null }
  },
  "verification_status": "auto_observed"  // 仅表示 UI 入口被观察到
}
```

### 2.3 API

```jsonc
{
  "schema_version": "0.2",
  "api_id": "api_3d77b1a2c4e6",
  "method": "POST",
  "url": "http://127.0.0.1:8080/api/system/user/remove", // 脱敏
  "host": "127.0.0.1:8080",
  "path": "/api/system/user/remove",
  "path_pattern": null,                // 归一模板需 Agent 确认，默认 null
  "origin_class": "same_origin",       // same_origin | third_party
  "request_metadata": { "headers": {}, "postDataShape": null, "query_keys": [] },
  "response_metadata": { "statuses": [200], "mimeType": "application/json", "responseHeaders": {}, "durationMs": 42, "failed": null },
  "response_body": null,               // 恒不采集；字段保留仅表示"未采集"
  "related_pages": [{ "page_id": "pg_2b90…", "first_seen": "…", "last_seen": "…" }],
  "evidence_refs": ["ev_net0102030405"],
  "first_seen": "2026-11-27T08:02:10.100Z",
  "last_seen": "2026-11-27T08:04:55.900Z",
  "call_count": 3
}
```

### 2.4 Evidence

```jsonc
{
  "schema_version": "0.2",
  "evidence_id": "ev_inf0708090a0b",
  "evidence_type": "DOM | Route | Menu | Network | Screenshot | Manual Confirmation",
  "source": "out/pages/P002.json.buttons[7] + network[3]",
  "page_id": "pg_2b90…",
  "api_id": "api_3d77…",               // 可空
  "timestamp": "2026-11-27T08:05:00.000Z",  // ISO，统一时间格式
  "observation": "按钮“删除”与 POST /api/system/user/remove 同页出现，命名相似",
  "capture_method": "agent_inference | Runtime.evaluate | Network.responseReceived | Page.captureScreenshot | human",
  "evidence_level": "E3",
  "confidence": "low",                 // 枚举，非概率
  "verification_status": "auto_inferred",
  "related_entities": [{ "entity_type": "function", "entity_id": "fn_9c10…", "relation": "supports" }],
  "basis": "同页共现 + 路径含 remove + 按钮命中危险词表",
  "verification_plan": "测试环境受控点击一次并抓包；或查前端事件绑定",
  "active": true,
  "conflicts_with": [],
  "supersedes": null
}
```

### 2.5 Relation（本次新增的第五实体）

关联独立成实体，使"为什么 A 与 B 有关"可携带证据、等级、核验状态，且不污染实体本身。

```jsonc
{
  "schema_version": "0.2",
  "relation_id": "rel_1f2e3d4c5b6a",
  "from": { "entity_type": "function", "entity_id": "fn_9c10…" },
  "to": { "entity_type": "api", "entity_id": "api_3d77…" },
  "relation_type": "co_occurrence | naming_similarity | temporal_adjacency | verified_causation | menu_hierarchy | route_hierarchy | observed_navigation | business_parent",
  "link_level": "L1",                  // L0–L4，独立于 evidence_level
  "evidence_level": "E3",
  "verification_status": "auto_inferred",
  "evidence_refs": ["ev_inf0708090a0b"],
  "active": true,
  "conflicts_with": []
}
```

### 2.6 实体关系总览 [新增设计]

```mermaid
erDiagram
    PAGE ||--o{ FUNCTION : exposes
    PAGE ||--o{ API : observed_on
    FUNCTION }o--o{ API : "Relation(L1-L4)"
    PAGE ||--o{ EVIDENCE : evidenced_by
    FUNCTION ||--o{ EVIDENCE : evidenced_by
    API ||--o{ EVIDENCE : evidenced_by
```

---

## 3. ID 派生规则 [新增设计]

通用形式：`<prefix>_<sha256(规范化身份字符串) 的前 12 位十六进制>`。前缀：`pg_ / fn_ / api_ / ev_ / rel_`。

### 3.1 page_id

```text
规范化身份 = origin + "|" + pathname + "|" + hash_path
  origin：scheme/host 小写，去掉默认端口（80/443）
  pathname：保留，去尾部 "/"（根 "/" 除外），大小写敏感
  hash_path：hash 中 "?" 之前的部分；无 hash 时为空
  不含：query 值、query 键、fragment 查询、页面状态、display_id
page_id = "pg_" + sha256(规范化身份)[:12]
```

**身份边界 [冻结]**：
- 不同 hash_path → 不同 `page_id`。
- 相同身份 + 不同查询参数 → **同一 `page_id`**，差异记入 `instances[].query_keys`。
- 不同页面状态（登录与否、角色）→ **同一 `page_id`**，差异记为不同 observation/evidence。
- URL 路径中的动态段（如 `/user/123`）默认按原样产生不同 `page_id`；`path_pattern` 归一需 Agent 确认后另记，**不自动合并**。
- `page_id` 不得作为 URL 查询参数传递 [冻结]。

### 3.2 function_id

```text
规范化身份 = page_id + "|" + lower(trim(label)) + "|" + dom_role + "|" + dom_index
  dom_role：button / field / dialog / row_action
  dom_index：同类元素在当前页面 DOM 顺序中的序号（文本为空时用 role+index）
function_id = "fn_" + sha256(规范化身份)[:12]
```

说明：DOM 重排可能改变 `dom_index` 从而改变 ID；这是已知限制，通过 evidence 历史保留应对，不覆盖旧证据。

### 3.3 api_id

```text
规范化身份 = method + "|" + host + "|" + path
  path 默认原样（不自动归一动态段，避免误合并）
api_id = "api_" + sha256(规范化身份)[:12]
```

同一 URL 不同 method → 不同 `api_id`；查询参数不参与；浏览器扩展请求不建实体。

### 3.4 evidence_id

```text
规范化身份 = scan_id + "|" + page_id + "|" + evidence_type + "|" + capture_method + "|" + observed_at + "|" + local_seq
evidence_id = "ev_" + sha256(规范化身份)[:12]
```

每次采集生成新 ID；`scan_id`/`observed_at`/`local_seq` 保证**同一页面多次观察产生不同 evidence_id**，历史证据只追加不覆盖。

### 3.5 relation_id

```text
规范化身份 = from_entity_id + "|" + relation_type + "|" + to_entity_id + "|" + sorted(evidence_refs)
relation_id = "rel_" + sha256(规范化身份)[:12]
```

同一对实体在不同证据集下可有多个 relation；冲突关系并存，靠 `active`/`conflicts_with` 区分。

### 3.6 碰撞处理 [冻结]

1. 生成 ID 时写入 `manifest.json` 的 `id_registry`（id → 规范化身份）。
2. 同一 id 映射到**相同**身份 → 视为幂等，复用实体。
3. 同一 id 映射到**不同**身份 → 判定碰撞：把哈希长度从 12 位扩到 16 位重算；仍碰撞则追加 `_r2` 后缀。
4. 每次碰撞写一条 `evidence_type=Manual Confirmation`、`verification_status=pending_review` 的记录，不静默处理。
5. 12 位十六进制碰撞概率极低；此规则是防御性约定，不预期常态触发。

---

## 4. Evidence Model [新增设计]

### 4.1 三字段正交（禁止合并）

| 字段 | 取值 | 回答 | 谁填 |
|---|---|---|---|
| `evidence_level` | E1/E2/E3/E4 | 证据来自哪里、多直接 | Core（E1）/ Agent（E3）/ 人工（E2） |
| `confidence` | `unknown/low/medium/high` | 推断有多可信 | 仅 E3；Core 初值 `unknown` |
| `verification_status` | `auto_observed/auto_inferred/pending_review/human_confirmed/human_rejected` | 核验到什么程度 | Core / Agent / 人工 |

**规则**：
- `confidence`：E1/E2 事实 = `unknown`（事实不需要打分）；E4 = `unknown`；仅 E3 可 `low/medium/high`，且必须同时有 `basis`、`verification_plan` 和至少 1 个 `evidence_id`。
- `verification_status`：Core 采集的观察 = `auto_observed`；推断 = `auto_inferred`；需人工看 = `pending_review`；人工认可 = `human_confirmed`（必填 `verified_by`/`verified_at`）；人工否定 = `human_rejected`（同样必填）。
- 严禁把 `confidence=high` 写成 `human_confirmed`；严禁把 E1 事实写 `confidence=high`。

### 4.2 冲突与历史 [冻结]

```text
新证据只追加，不改旧证据的 observation/evidence_level/confidence
结论互斥 → 双方互写 conflicts_with → 相关实体进入冲突集
人工核验后可写 supersedes 指向替代证据；旧证据 active:false 但保留
未观察到 → E4 + "未观察到 X"，禁止写 "X 不存在"
```

### 4.3 推断必带引用 [冻结]

任何 E3 结论（含 Function→API 关联、business_parent、page_type 分类）必须引用至少一个 `evidence_id`；缺引用的推断在校验阶段被拒绝。

---

## 5. 三棵树的数据结构与生成规则 [新增设计]

### 5.1 Page Tree —— 三种关系独立

```jsonc
{
  "schema_version": "0.2",
  "tree_id": "ptree_scan_20261127T080000Z_a1b2",
  "relations": {
    "menu_hierarchy": [{ "relation_id": "rel_…", "page_id": "pg_…", "parent_page_id": null, "label": "商品管理 Items", "depth": 0, "evidence_level": "E1" }],
    "route_hierarchy": [{ "relation_id": "rel_…", "page_id": "pg_…", "parent_page_id": null, "path": "#/orders", "evidence_level": "E1" }],
    "observed_navigation": [{ "relation_id": "rel_…", "from_page_id": "pg_orders", "to_page_id": "pg_detail", "via": "link", "evidence_level": "E1" }],
    "business_parent": [{ "relation_id": "rel_…", "from_page_id": "pg_orders", "to_page_id": "pg_detail", "evidence_level": "E3", "verification_status": "auto_inferred" }]
  }
}
```

**生成规则**：`menu_hierarchy` 来自 `menuItems[].depth`（E1，**不等于业务流程**）；`route_hierarchy` 来自 `hash_path` 分段（E1）；`observed_navigation` 来自 `links[].href` 命中已发现页面（E1）；`business_parent` 仅由 Agent 从 E1 关系提出（E3）。共享表头 ≥3 **不生成业务关系**，只作提示。

### 5.2 Function Tree —— 分类默认 unknown

```jsonc
{
  "schema_version": "0.2",
  "tree_id": "ftree_scan_20261127T080000Z_a1b2",
  "nodes": [{
    "function_id": "fn_9c10…",
    "page_id": "pg_2b90…",
    "label": "删除用户",
    "function_type": "unknown",   // 有 E2 证据才改成 delete 等
    "parent_function_id": null,
    "link_level": "L1",
    "evidence_refs": ["ev_dd1122334455"]
  }]
}
```

**生成规则**：Core 从 `buttons/fields/dialogs/表格操作列` 生成入口节点，`function_type` 一律 `unknown`；行内按钮挂到表格节点下；Agent 分类需给 `evidence_id` 且标 E3；人工确认标 E2。

### 5.3 Documentation Tree —— 只做索引

```jsonc
{
  "schema_version": "0.2",
  "tree_id": "dtree_scan_20261127T080000Z_a1b2",
  "reading_order": ["00_Overview/scan_summary.md", "01_Page_Tree/page_tree.json", "03_API_Inventory/api_index.json", "02_Function_Tree/function_tree.json", "04_Business_Flows/candidate_flows.md", "05_Evidence/evidence_index.json", "06_Open_Issues/open_issues.md"],
  "nodes": [{
    "doc_id": "03_API_Inventory",
    "path": "03_API_Inventory/api_index.json",
    "generated_by": "core | agent | human",
    "editable": false,
    "schema_version": "0.2",
    "source_hash": "sha256:9f2c…",
    "entity_refs": [{ "entity_type": "api", "entity_id": "api_3d77…" }]
  }]
}
```

**生成规则**：Documentation Tree **只存索引、阅读顺序、生成者、版本、实体 ID 引用**；不复制 Page/Function/API 内容。节点用 `entity_refs` 指向稳定 ID，实体详情始终回读实体文件。Core 产物 `editable:false`；Agent 分析写独立文件或 `04/06` 区；`source_hash` 变化即提示产物过期。

---

## 6. L0–L4 关联等级定义 [新增设计]

关联等级（`link_level`）独立于 `evidence_level`，描述**关系强度**。

| 级别 | 名称 | 判定条件 | 可否写"触发" | 典型 `verification_status` |
|---|---|---|---|---|
| **L0** | Unknown | 无任何关联线索 | 否 | `pending_review` |
| **L1** | Co-occurrence | 功能与 API 在同一页面出现 | 否 | `auto_inferred` |
| **L2** | Naming similarity | 文本 token 与路径段语义相似（有中文映射表） | 否 | `auto_inferred` |
| **L3** | Temporal adjacency | 有点击后短窗口请求序列证据（需交互/日志） | 候选触发 | `pending_review` |
| **L4** | Verified causation | 人工核验或后端代码/日志确认 | 可写"触发" | `human_confirmed` |

**冻结**：
- **自动推断最高 L2**。Core 与默认 Agent 流程不得产出 L3/L4。
- L1/L2 一律写 `co_occurrence`/`naming_similarity`，禁止写 `triggers`/`calls`。
- L2 匹配只用保守映射表（导入/导出/删除/编辑/新增 ↔ import/export/delete/update/create），每条必须写 `basis`，`confidence` 不得高于 `medium`。
- 未观察到关联 → L0 + "未观察到因果"，禁止写"无关联"。

---

## 7. V1 到 V2 的迁移策略 [新增设计]

### 7.1 并存与读取

| 场景 | 处理 |
|---|---|
| 无参数运行 | 完全走 V1 代码路径，输出与现在一致 |
| `--schema-version v2` | 写 `out/v2/` 实体与树；不触碰 V1 产物 |
| V2 读取器读 V1 产物 | 无 `schema_version` 视为 `v1.0`；映射 `pages/P00X.json` → Page 实体 |
| 未知 `schema_version` | 尽力解析 + 未知字段入 `_unknown`；不丢弃、不崩溃 |
| Schema 校验失败（新写入） | 拒绝写入 + 写错误日志；不静默降级 |

### 7.2 迁移脚本（未来实现，本阶段不写）

`scripts/migrate-v1-v2.mjs`：只读 `out/pages/*.json` + `queue.json` + `events.jsonl`；写 `out/v2/`；字段映射见下表；不覆盖原文件；输出迁移报告（条数、失败项、ID 对照表）。

| V1 字段 | V2 落点 |
|---|---|
| `itemId` | `display_id`（`page_id` 由 `url` 现场派生） |
| `url` / `route` / `title` | Page 同名字段（脱敏值沿用） |
| `tables/fields/buttons/links/dialogs/counts/risk` | Page.components / counts / risk |
| `network[]` | API 实体 + Network Evidence |
| `screenshot` | Screenshot Evidence + 文件路径 |
| `Evidence_Log.md` 的 `EV-P00X` | 占位 Evidence（标 `verification_status=pending_review`，不冒充真实核验） |

### 7.3 兼容边界 [冻结]

不删除、不重命名 `out/pages/P00X.json`、`out/docs/*.md`、`summary.json`、`queue.json`；`build` 能力保持。V2 是增量层，不是替换层。

---

## 8. MCP 八个 Tool 输入输出 Schema [新增设计，v0.3 才实现]

统一信封：所有返回 `{ ok: boolean, schema_version: "0.2", data: object, error?: { code, message } }`。所有 Tool 默认只读，`start_scan` 是唯一有副作用者。

### 8.1 `connect_browser`
```jsonc
// input
{ "host": "127.0.0.1", "port": 9222, "url_contains": "http://127.0.0.1:8080" }
// output.data
{ "connection_id": "conn_a1b2", "targets": [{ "type": "page", "url": "…", "selected": true }] }
// errors: PORT_UNREACHABLE / NO_PAGE_TARGET / NO_MATCH / NON_LOOPBACK_HOST
// 副作用：无；权限：仅回环；不返回 Cookie/Token/WS URL
```

### 8.2 `start_scan`
```jsonc
// input
{ "connection_id": "conn_a1b2", "allow_origin": "http://127.0.0.1:8080", "url": "/#/dashboard",
  "max_pages": 10, "max_runtime_ms": 300000, "stable_ms": 800, "screenshot": false,
  "schema_version": "v2", "idempotency_key": "scan-20261127-order" }
// output.data（立即返回）
{ "task_id": "scan_20261127T080000Z_a1b2", "status": "running", "created_at": "…" }
// errors: MISSING_ALLOW_ORIGIN / DUPLICATE_TASK / INVALID_PARAM
// 副作用：有（导航 + 写本地产物）；幂等：同 idempotency_key 且 running/queued → 返回既有 task_id
// 不同参数不得复用结果：idempotency_key 由完整参数规范化生成，参数不同则 key 不同
```

### 8.3 `get_scan_status`
```jsonc
// input
{ "task_id": "scan_…" }
// output.data
{ "task_id": "…", "status": "running|completed|failed|cancelled|timed_out",
  "progress": { "pages_done": 4, "pages_total_budget": 10, "elapsed_ms": 42000 },
  "counts": { "pages": 4, "endpoints": 21, "failed": 1 },
  "started_at": "…", "finished_at": null, "artifacts": { "out_dir": "./out/v2" }, "error": null }
// errors: UNKNOWN_TASK；超时/失败保留已完成产物；取消写 out/STOP
```

### 8.4 `list_pages`
```jsonc
// input
{ "scan_id": "scan_…", "status": "observed", "limit": 50, "cursor": null }
// output.data
{ "items": [{ "page_id": "pg_…", "display_id": "P005", "title": "…", "route": "#/…", "risk": "A", "status": "observed" }],
  "next_cursor": null, "total": 8 }
// errors: UNKNOWN_SCAN / INVALID_CURSOR；只读；不返回 textSample
```

### 8.5 `get_page_detail`
```jsonc
// input
{ "page_id": "pg_…", "include": ["components", "functions", "api_refs", "evidence_refs"] }
// output.data
{ "page": {…Page 实体…}, "functions": [{…}], "api_refs": [{…}], "evidence_refs": ["ev_…"] }
// errors: UNKNOWN_PAGE；只读；不返回响应体/完整 Cookie
```

### 8.6 `list_api_calls`
```jsonc
// input
{ "method": "POST", "host": "127.0.0.1:8080", "path_contains": "/user", "page_id": null, "limit": 100 }
// output.data
{ "items": [{…API 实体…}], "total": 12, "next_cursor": null }
// errors: INVALID_FILTER；只读；不返回请求体原文/响应体/敏感头
```

### 8.7 `get_site_trees`
```jsonc
// input
{ "scan_id": "scan_…", "tree": "all|page|function|documentation" }
// output.data
{ "page_tree": {…}, "function_tree": {…}, "documentation_tree": {…} }
// errors: UNKNOWN_SCAN；只读；树只含 ID/标签/关系/等级，不含截图二进制
```

### 8.8 `get_evidence`
```jsonc
// input
{ "evidence_id": "ev_…" }
// 或
{ "page_id": "pg_…", "function_id": "fn_…", "api_id": "api_…", "verification_status": "pending_review" }
// output.data
{ "items": [{…Evidence 实体…}], "total": 3 }
// errors: 无匹配返回空数组；只读；截图证据只给路径与元数据，不内联 PNG
```

### 8.9 安全边界 [冻结]
不暴露点击/提交/删除/付款能力；不主动触发 POST/PUT/PATCH/DELETE；不返回 Cookie/Token/敏感头；不返回原始响应正文；仅回环连接；产物只写本地。

---

## 9. Core Service 与 CLI/MCP 的依赖关系 [新增设计]

```mermaid
graph TD
    CLI[CLI Adapter 现有] --> SVC[Core Service]
    MCP[MCP Adapter v0.3] --> SVC
    SVC --> CDP[browser/cdp]
    SVC --> RUN[crawler/runner]
    SVC --> INS[inspector + network + menus]
    SVC --> VAL[core/validate 新增]
    SVC --> ID[core/identity 新增]
    SVC --> MODEL[core/model + evidence + trees 新增]
    SVC --> IO[core/fsutil + redact]
    MCP -.不可反向依赖.-> X[Core 不 import MCP]
```

**冻结规则**：
1. Core 不 import 任何 MCP 依赖，不感知 MCP 存在。
2. CLI 与 MCP 都调用同一 Core Service；CLI 保留 `doctor/scan/build/help`。
3. Core Service 由 `cli.mjs` 抽出的逻辑形成（`scan-service.mjs`），`buildArtifacts` 变为可复用导出函数。
4. Skill 只读产物、不实现采集；MCP 不生成业务语义。
5. 不重组 `src/` 现有目录；新增文件放 `src/core/` 与 `schemas/`。

---

## 10. RuoYi-Vue3 隔离测试计划 [新增设计（仓库信息为事实）]

### 10.1 部署前置（先验证部署，再谈采集）[尚未验证假设]

```text
目录：F:/WorkSpace/web-recon-validation/ruoyi/（独立，不在 web-recon 内）
版本：RuoYi-Vue3 v3.9.2 [事实]；部署时锁定 commit 并记录 [待验证]
依赖检查（待验证具体版本）：Node/yarn（前端）、JDK+Maven（后端）、MySQL、Redis
隔离：前端依赖装在上述目录；不改 web-recon/package.json；浏览器 profile 独立；端口 9333；out-ruoyi/
```

### 10.2 部署成功判据（必须先满足）

1. 前端 `http://127.0.0.1:<port>` 可访问。
2. 后端接口返回正常（登录接口可用）。
3. 用官方虚构账号登录成功，看到菜单。
4. 以上任一失败 → 记录阻塞原因并暂停，不进入采集。

### 10.3 采集计划（部署成功后）

按 `06-RuoYi_Validation_Plan.md` 的 11 项范围执行；`--allow-origin` 锁本地；`--schema-version v2` 启用新模型；加载 Skill 出报告；产物只本地保存。

### 10.4 验收要点

页面发现 ≥90%、路由去重（查询参数不产生新 page_id）、Function Tree 分类默认 unknown、API 关联默认 L1/L2、Evidence 可追溯到文件、未知项 ≥5 条、Agent 报告 100% 带等级且无越级断言。

---

## 11. v0.2 分批实施任务 [新增设计]

| 批次 | 任务 | 产出 | 依赖 |
|---|---|---|---|
| **A. 身份与实体** | `identity.mjs`（五类 ID + 规范化 + 碰撞）、`model.mjs`（五实体构造）、`schemas/*.schema.json`、`validate.mjs` | ID 稳定、实体可构造、写入校验 | 无 |
| **B. Evidence** | `evidence.mjs`（三字段、confidence 枚举、verification 枚举、冲突并存、推断引用校验） | Evidence/Relation 实体 | A |
| **C. 三棵树** | `trees.mjs`（关系分离、unknown 分类、索引树） | 三棵树 JSON | A、B |
| **D. Service 抽取** | `scan-service.mjs`（从 cli 抽出 scan/build）；`--schema-version v2` 分支；V1 路径保持 | CLI+MCP 共用 Service，V1 不回归 | A–C |
| **E. 导出与兼容** | V2 导出到 `out/v2/`；`build` V1 不变；迁移脚本（可延后） | 双版本并存 | D |
| **F. 复验** | demo 端到端 + 测试扩充 + 文档同步 | 全部验收通过 | A–E |

**明确不做**：v0.2 不实现 MCP Server、不实现 `export_report`、不开放受控交互、不重组 src、不引入新依赖。

---

## 12. 每阶段自动化验收标准 [新增设计]

| 批次 | 自动化验收（`node --test tests/` 新增用例） | 命令级验收 |
|---|---|---|
| A | ID 跨扫描一致；同 URL 不同 query 同一 page_id；同 ID 不同身份触发碰撞处理；五实体必填字段与枚举校验；未知字段进 `_unknown` | `node --test tests/` 全通过；`git diff --check` |
| B | confidence 仅 E3 可非空且为枚举；E3 必有 evidence_id/basis/verification_plan；conflicts 双向且旧证据不变；未观察写 E4；L1/L2 禁止 triggers | 单测全通过 |
| C | 四种 Page 关系互不混淆；Function 分类默认 unknown；Documentation Tree 节点无实体正文副本、entity_refs 指向稳定 ID | 单测全通过 |
| D | V1 默认输出字段与文件名与基线逐字一致；`--schema-version v2` 写 `out/v2/` 且不改 V1；CLI `doctor/scan/build/help` 可用 | `node examples/smoke.mjs` 通过；demo scan V1 产物对比无差异 |
| E | V2 产物校验全通过；V1 读取器能读旧产物；未知版本不崩溃；迁移脚本不覆盖原文件 | demo V2 scan + build 双路径通过 |
| F | 全量测试 + smoke；敏感数据扫描（无 Cookie/Token 明文）；demo 端到端截图/接口/树/证据齐全 | `node --test tests/`、`node examples/smoke.mjs`、`git diff --check`、敏感串 grep 清零 |

全局验收：所有测试通过；无新增第三方依赖；无企业数据；未 commit/push/tag；现有未提交改动保留。

---

## 13. 被取代表述与同步修正 [新增设计]

| 文档 | 原表述（作废） | 冻结后 |
|---|---|---|
| `02` §5 | `confidence` 用 `0..1` 数值 | `unknown/low/medium/high` 枚举 |
| `02` §5 | `verification_status` 用 `Observed/Inferred/Human Verified/Unknown/Contradicted` | `auto_observed/auto_inferred/pending_review/human_confirmed/human_rejected` |
| `04` | `confidence: 0.4` / `confidence ≤ 0.5` | 枚举值；L2 不得高于 `medium` |
| `07` §4/§7 | "默认双写" | V1 默认，V2 显式启用，不默认双写 |
| `07` §7 | "confidence 数值 vs 枚举"争议 | 已冻结为枚举 |
| 全部 | 四实体 | 五实体（新增 `Relation`） |

本次已同步修正上述文件的对应段落，并在各文件顶部标注以本文为准。

---

## 14. 冻结状态与未决项

**已冻结**：五项争议、五类 ID 派生与碰撞、Evidence 三字段与枚举、L0–L4、三棵树、V1/V2 并存、MCP 八 Tool 形状、Service 依赖、实施批次与验收。

**尚未验证的假设**：
- RuoYi-Vue3 精确 commit、各依赖版本、部署是否成功。
- SHA-256 12 位碰撞的实际触发（预期极低）。
- 动态路径 `path_pattern` 归一的准确性（需 Agent 确认）。
- 受控交互（L3/L4）如何安全实现——推迟到 v0.4，本阶段不设计。

**本阶段完成即停止，等待确认；不开始编码。**
