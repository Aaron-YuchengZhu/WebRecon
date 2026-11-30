# 03 — 三种树的设计（Page Tree / Function Tree / Documentation Tree）

> **冻结声明**：`08-Decision_Freeze.md` 已冻结最终决策。`verification_status` 用新五值（`human_confirmed` 等），三棵树以 08 §5 为准。
> **本文是未来设计。** 当前代码仅有 `System_Tree.md` 中的菜单树（Mermaid）+ 页面表 + 共享表头关系提示，以及每页 `P00X.md`。
> 三棵树是 WebRecon 的核心产品能力：把扁平采集结果组织成"系统有哪些页面 → 每页能做什么 → 分析资料在哪读"。
> 核心原则：**树是索引和导航，不是业务结论的容器。** 每个节点都必须能回溯到 Evidence。

---

## 0. 三棵树的分工（一张表说清）

| 树 | 回答的问题 | 主要数据来源 | 谁生成 | 是否可以等同于业务流程 |
|---|---|---|---|---|
| **Page Tree** | 系统有哪些页面、怎么组织 | 菜单、路由、观察到的跳转、页面实例 | Core 生成骨架，Agent 补关系 | 否。菜单层级 ≠ 业务流程 |
| **Function Tree** | 每个页面提供什么功能 | 按钮、字段、弹窗、表格操作 | Core 生成入口，Agent 分类 | 否。功能入口 ≠ 业务操作结果 |
| **Documentation Tree** | 分析资料在哪、先读什么 | 采集产物 + Agent 报告 + 人工结论 | Core 建索引，Agent 写内容，人工确认 | 否。只是导航 |

---

## 1. Page Tree

### 1.1 三种关系必须分开（当前最大的缺陷）[设计]

当前 `renderSystemTree`（`render.mjs:64-92`）把三件事混在一张图里：菜单树、页面表、"shared columns"关系。v0.2 拆成三个独立关系集合：

```jsonc
{
  "page_tree": {
    "schema_version": "0.2",
    "generated_at": "2026-11-27T08:10:00.000Z",
    "roots": ["pg_root_dashboard"],
    "relations": {
      "menu_hierarchy": [ /* 来自 menuItems.depth，E1，仅导航组织 */ ],
      "route_hierarchy": [ /* 来自 route.path 前缀，E1，仅地址结构 */ ],
      "observed_navigation": [ /* 来自页面内 link/menu href 指向，E1 */ ],
      "business_parent": [ /* Agent 推断，E3，需人工确认才升级 */ ]
    }
  }
}
```

| 关系类型 | 来源 | 证据等级 | 能否当业务流程 |
|---|---|---|---|
| `menu_hierarchy` | `menuItems[].depth`（`probe.mjs:75`） | E1 | **否**。菜单是权限/导航组织 |
| `route_hierarchy` | `route.path` 前缀（如 `#/orders` → `#/orders/detail`） | E1 | **否**。路由是地址结构 |
| `observed_navigation` | `links[].href` / `menuItems[].href` 指向已发现页面 | E1 | 提示，不等于流程顺序 |
| `business_parent` | Agent 基于以上 + 业务语义 | E3 | 需人工确认 |

**明确禁止**：把 `menu_hierarchy` 直接画成业务流程；把"共享 ≥3 表头"（当前 `render.mjs:80-88`）当成页面关系事实。当前 demo 站 8 页全互联就是反例（`01` §5.1）。

### 1.2 节点结构

```jsonc
{
  "page_id": "pg_2b90…",
  "display_id": "P004",
  "label": "订单列表",
  "menu_path": ["商品管理 Items", "订单列表"],
  "route": "#/orders",
  "children": [],
  "relation_type": "menu_hierarchy",
  "evidence_level": "E1",
  "evidence_refs": ["ev_menu_004"],
  "status": "observed | visit_failed | restricted | needs_review",
  "note": null
}
```

`visit_failed` / `restricted` 页面保留节点并显式标注状态（`02` §2.5），不静默丢弃。

### 1.3 生成规则 [设计]

1. Core 从所有 Page 的 `menu` 字段构建 `menu_hierarchy`（沿用 `buildMenuTree` 的去重与 depth 栈逻辑，`menus.mjs:12-29`），但**去掉 `toMermaid` 里把它画成单一树**的做法，改为多关系集合。
2. Core 从 `route.path` 构建 `route_hierarchy`（hash 路径按 `/` 分段）。
3. Core 从 `links[].href` 与 `menuItems[].href` 解析目标 `page_id`，构建 `observed_navigation`。
4. Agent 只读以上三类 E1 关系，提出 `business_parent` 候选，标 E3 + `verification_plan`。
5. 同一页面允许出现在多个关系下（多父节点），不强制单树。

### 1.4 具体示例（Mermaid，多关系分图）[设计示意]

```mermaid
graph TD
  subgraph MENU["menu_hierarchy (E1, 仅导航)"]
    M1["仪表盘"] --> M2["商品管理 Items"]
    M2 --> M3["订单列表"]
    M2 --> M4["订单详情"]
  end
  subgraph ROUTE["route_hierarchy (E1, 仅地址)"]
    R1["#/orders"] --> R2["#/orders/detail"]
  end
  subgraph NAV["observed_navigation (E1)"]
    N1["订单列表"] -->|"查看链接"| N2["订单详情"]
  end
```

```mermaid
graph LR
  A["订单列表 [E1]"] -. "business parent? [E3, 待确认]" .-> B["订单详情 [E1]"]
```

---

## 2. Function Tree

### 2.1 目标与边界 [设计]

当前 `buttons[]` 只有文本和 `risky` 标记，没有层级、没有分类、没有结果状态（`01` §1.4）。Function Tree 要把"页面上能看到什么操作入口"组织成树，同时**不冒充业务操作定义**。

### 2.2 节点结构（复用 `02` §3 的 Function 实体）

```jsonc
{
  "function_id": "fn_9c10…",
  "page_id": "pg_2b90…",
  "label": "删除用户",
  "function_type": "unknown",       // Core 初值；Agent 分类后标 E3
  "auto_classified": false,
  "ui_entry_evidence": "E1",
  "interaction_evidence": "E4",     // Core 不点击，永远是 E4 直到有 E2
  "related_apis": [],
  "children": [],                   // 用于 Upload → Parse → Import 这类子步骤
  "evidence_refs": ["ev_dom_031"]
}
```

### 2.3 功能分类如何确定 [设计]

- **Core 初值**：`function_type = "unknown"`，`auto_classified = false`。即使按钮文本命中 `DANGEROUS_LABELS` 也只写 `risky=true`，不写 `delete`。
  - 理由：中文"确认"可能是对话框确认而非审批；英文"add"可能是加入购物车。`isDangerousLabel` 是安全启发式，不是业务分类器。
- **Agent 分类**：由 Skill 指导，结合按钮文本、所在表格/弹窗、页面标题、同页字段，给出 `function_type`，标 `E3`，写 `basis`。
- **人工确认**：业务方或 IT 确认后，`function_type` 标 `E2`，`verification_status = human_confirmed`。

### 2.4 生成规则 [设计]

1. Core 从 `buttons[]`（含 `inTableRow`）、`fields[]`（搜索/筛选入口）、`dialogs[]`（弹窗代表的操作组）、`tables[].headers` 中的"操作"列生成 Function 入口节点。
2. 行内按钮（`inTableRow=true`）挂到表格节点下；弹窗内的字段挂到弹窗节点下。
3. `function_type` 一律 `unknown` 起步，杜绝自动生成冒充人工确认。
4. Agent 通过 Skill 补分类、补 `related_apis` 候选（E3）、补 `verification_plan`。
5. 存在多个入口指向同一操作（如"新增"按钮 + 弹窗"提交"按钮）时，Agent 可合并为一个 Function，多个 `ui_elements`，并保留合并证据。

### 2.5 具体示例（Markdown）[设计示意]

```markdown
# Function Tree — 用户管理页 [E1: P002]

- 用户管理页 [page pg_2b90…]
  - 查询区 [E1]
    - 搜索框（ placeholder=按姓名或邮箱搜索 ）[E1, type=unknown]
  - 用户列表 [E1]
    - 分页 [E1]
    - 行操作 [E1]
      - 编辑 [E1 入口；实际行为 E4；关联 API 候选 E3]
      - 删除 [E1 入口；实际行为 E4；关联 API 候选 E3]
  - 弹窗 [E1]
    - 新增用户 [E1 存在；字段 4 个；提交行为 E4]
```

上面出现的 `type=unknown` 是**正确的 v0.2 初始状态**；把它写成 `type=delete` 而无 E2 来源就是违规。

---

## 3. Documentation Tree

### 3.1 定位 [设计]

Documentation Tree **不是文档管理系统**，而是一份静态索引：告诉 Agent "有哪些分析资料、谁生成、按什么顺序读、版本是什么、哪些不能改"。

### 3.2 固定顶层分类（对应任务建议的 7 类）

| 目录 | 内容 | 生成者 | 可否被 Agent 覆盖 |
|---|---|---|---|
| `00_Overview` | 扫描命令、范围、授权、时间、页面/端点统计 | Core | 否 |
| `01_Page_Tree` | 三关系 Page Tree + 页面清单 | Core（骨架）+ Agent（关系候选） | 只写 `*_analysis.md` 补充文件 |
| `02_Function_Tree` | Function Tree | Core（入口）+ Agent（分类） | 只写补充文件 |
| `03_API_Inventory` | API 实体索引 | Core | 否 |
| `04_Business_Flows` | Mermaid 流程图、候选流程 | Agent | 是（Agent 产物区） |
| `05_Evidence` | Evidence 实体索引与冲突记录 | Core（采集证据）+ Agent（推断证据）+ 人工（核验） | 只追加，不删除 |
| `06_Open_Issues` | 未知项、待确认问题、验证计划 | Agent + 人工 | 是 |

### 3.3 生成时间与版本 [设计]

每份文档头部写入统一 frontmatter（Core 生成时填，Agent 改内容时**只更新 `updated_at` 与 `generated_by`，不改 `source_hash`**）：

```yaml
---
doc_id: 03_API_Inventory
schema_version: "0.2"
generated_at: 2026-11-27T08:10:00.000Z
updated_at: 2026-11-27T08:20:00.000Z
generated_by: core            # core | agent | human
source_files: [out/pages/P001.json, out/pages/P002.json]
source_hash: sha256:9f2c…     # 生成时采集数据快照；用于检测“产物已过期”
editable: false
---
```

`source_hash` 变化即表示底层采集数据已更新，Agent 报告应标为"基于旧快照"，需要重读。

### 3.4 防止 Agent 覆盖原始采集数据 [设计]

三层防护：

1. **目录隔离**：`00/01/02/03/05` 的 Core 产物设 `editable:false`；Agent 的分析写到同目录的 `*_analysis.md` 或 `04/06` 专属区。
2. **只追加的证据区**：`05_Evidence` 的实体文件只追加；冲突用 `conflicts_with` + `active:false`（`02` §5.4），不删旧条目。
3. **哈希校验**：`source_hash` 与 `generated_by` 写入 frontmatter；Agent 若改写 Core 产物，`git diff` 与 `generated_by` 都能暴露。

> 注意：这是约定 + 文件布局层面的保护，不是运行时强制锁。个人项目不需要引入权限系统。

### 3.5 索引示例（JSON）[设计示意]

```jsonc
{
  "schema_version": "0.2",
  "generated_at": "2026-11-27T08:10:00.000Z",
  "recommended_reading_order": [
    "00_Overview/scan_summary.md",
    "01_Page_Tree/page_tree.json",
    "03_API_Inventory/api_index.json",
    "02_Function_Tree/function_tree.json",
    "04_Business_Flows/candidate_flows.md",
    "05_Evidence/evidence_index.json",
    "06_Open_Issues/open_issues.md"
  ],
  "nodes": [
    {
      "doc_id": "03_API_Inventory",
      "path": "03_API_Inventory/api_index.json",
      "generated_by": "core",
      "editable": false,
      "source_hash": "sha256:9f2c…",
      "evidence_level": "E1",
      "updated_at": "2026-11-27T08:10:00.000Z"
    },
    {
      "doc_id": "04_Business_Flows",
      "path": "04_Business_Flows/candidate_flows.md",
      "generated_by": "agent",
      "editable": true,
      "evidence_level": "E3",
      "updated_at": null
    }
  ]
}
```

### 3.6 具体示例（Markdown 索引）[设计示意]

```markdown
# Documentation Tree — 阅读顺序

1. `00_Overview/scan_summary.md` [Core, E1] — 先看扫描范围与授权
2. `01_Page_Tree/page_tree.json` [Core, E1] — 三种关系分开看，勿当业务流程
3. `03_API_Inventory/api_index.json` [Core, E1] — 只有方法/路径/状态，无业务语义
4. `02_Function_Tree/function_tree.json` [Core+Agent, E1/E3] — 功能入口与分类
5. `04_Business_Flows/candidate_flows.md` [Agent, E3] — 候选流程，虚线表推断
6. `05_Evidence/evidence_index.json` [Core+Agent+Human] — 逐条回溯
7. `06_Open_Issues/open_issues.md` [Agent+Human] — 未知项与验证计划

> 只读区（1/2/3/6）由 Core 生成，Agent 不要覆盖；分析写在 4/6 与 `*_analysis.md`。
> 每份文档的 `source_hash` 用于判断采集数据是否已更新。
```

---

## 4. 三棵树之间的引用 [设计]

```text
Page Tree 节点 ──page_id──> Function Tree 节点
Page Tree 节点 ──page_id──> Evidence（DOM/Route/Menu/Screenshot）
Function Tree 节点 ──function_id──> Evidence（DOM/Manual Confirmation）
Function Tree 节点 ──related_apis──> API 实体 ──api_id──> Evidence（Network）
Documentation Tree 节点 ──source_files──> 采集产物 ──> 上述三棵树的 JSON
```

Agent 的阅读闭环（Skill 应写入）：
1. 从 Documentation Tree 的推荐顺序进入。
2. 在 Page Tree 里定位目标页面（三种关系分清）。
3. 在 Function Tree 里列出该页功能入口（区分 E1 入口与 E4 结果）。
4. 在 API 索引里找候选接口（E1 存在、E3 语义）。
5. 逐条回 Evidence：确认每个结论的 `evidence_level / confidence / verification_status`。
6. 把未知项写进 `06_Open_Issues`，不补图。

---

## 5. 与当前实现的对应关系与迁移 [设计]

| 当前产物 | v0.2 去向 |
|---|---|
| `System_Tree.md` 的 Menu tree (Mermaid) | Page Tree 的 `menu_hierarchy`（E1） |
| `System_Tree.md` 的 Pages 表 | Page Tree 节点清单（含 `display_id`） |
| `System_Tree.md` 的 Page relationships (inferred) | `business_parent` 候选（E3）+ 共享表头仅作提示，不再画成主关系 |
| `P00X.md` 的 Buttons/Fields/Dialogs 段 | Function Tree 入口（E1） |
| `API_Inventory.md` | Documentation Tree `03` 节点 + API 实体索引 |
| `Evidence_Log.md` 的 `EV-P00X` | 升级为真实 Evidence 索引（`05`） |
| `Coverage_Report.md` | `00_Overview/scan_summary.md` |

**不做的改动**：不删除、不重命名当前五份 Markdown。v0.2 的 `build` 同时输出旧路径（`out/docs/*.md`，兼容 v0.1.1）与新路径（`out/docs/00..06/`，三棵树）。

---

## 6. 未解决的设计争议 [尚需确认]

1. Page Tree 是否允许一个页面有多个父节点？本文允许（多关系并存），但 Mermaid 呈现会复杂，需 Skill 给出绘制约定。
2. Documentation Tree 的七类目录是否需要在 v0.2 就全部落地？若资源紧张，可先落 `00/01/03/05/06`，`02/04` 由 Agent 首次分析时创建。
3. `source_hash` 变更后的"产物过期"提示，是写入文档头部警示，还是单独 `stale.json`？本文选前者，更轻。
4. Agent 的 `04_Business_Flows` 与 `06_Open_Issues` 是否应带 `verification_status`？本文认为应带，否则无法区分推断与确认。
