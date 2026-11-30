# 07 — 架构与迁移路线（v0.2 → v0.3 → v0.4）

> **冻结声明**：`08-Decision_Freeze.md` 已冻结最终决策。本文 §4.1/§7 的 V1/V2 兼容与 confidence 争议已按 08 修正（V1 默认、V2 显式启用、不默认双写；confidence 为枚举）。
> **本文是基于真实代码的设计，不是已完成的实现。**
> current state 见 `01`；目标模型见 `02`/`03`/`04`/`05`。
> 核心立场：**不为符合目标架构而立即重组 `src/`。** 能复用就复用，需要才小改。

---

## 0. 四层长期架构（目标，不是现状）

```text
┌──────────────────────────────────────────────────────────────┐
│ Agent 层        WorkBuddy / Trae / Claude Code（外部）        │
│                 理解目标、规划探索、读证据、分析业务、出报告    │
└───────────────┬──────────────────────────────────────────────┘
                │ 调用
┌───────────────▼──────────────────────────────────────────────┐
│ Adapters 层    CLI Adapter（现状，保留）                      │
│                MCP Adapter（v0.3，见 05；不反向依赖 Core）    │
└───────────────┬──────────────────────────────────────────────┘
                │ 调用公开 Service
┌───────────────▼──────────────────────────────────────────────┐
│ Core 层        cdp / config / fsutil / redact / probe /       │
│                summarize / collect / menus / runner / render  │
│                + 新增：identity / model / evidence / trees /    │
│                  scan service（v0.2 增量，不重组旧目录）       │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ Schemas & Data  Page/Function/API/Evidence + 三棵树 + 兼容视图 │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ Skill          唯一 SKILL.md：指导 Agent 用 Core/Tool 与分析  │
└──────────────────────────────────────────────────────────────┘
```

**当前状态**：只有 CLI Adapter + Core + Skill，数据模型是扁平的（`01`）。四层是演进方向，不是要立刻建的空壳。

---

## 1. 当前代码资产盘点（复用决策）

### 1.1 可直接复用（零改动）[事实]

| 模块 | 能力 | 复用理由 |
|---|---|---|
| `browser/cdp.mjs` | CDP 连接、navigate、evaluate、screenshot | 采集底座，工作正常 |
| `core/config.mjs` | 参数解析、origin 白名单 | 已支持 `--key=value`，校验正确 |
| `core/redact.mjs` | maskQuery / redactHeaders / redactText / isDangerousLabel | 脱敏单一来源，v0.1.1 已接入 |
| `core/fsutil.mjs` | writeJson / appendJsonl / readJson / writeScreenshot | IO 稳定 |
| `inspector/probe.mjs` | 只读 DOM 探针 | 结构是 v0.2 Page.components 的原始输入 |
| `inspector/summarize.mjs` | 脱敏 + counts + risk | 直接喂给 Page 实体 |
| `network/collect.mjs` | 被动网络元数据 + apiIndex | 直接喂给 API/Evidence 实体 |
| `discovery/menus.mjs` | buildMenuTree / flattenTree / toMermaid | 喂给 Page Tree 的 menu_hierarchy |
| `export/render.mjs` | 五份 Markdown 渲染 | 兼容视图继续用 |

### 1.2 小幅调整即可（不重写）[设计]

| 模块 | 调整 | 原因 |
|---|---|---|
| `crawler/runner.mjs` | 抽出 `Queue`/`runCrawl` 为 Service；补 `page_id` 计算、失败页占位、截图签名注入 | 让 CLI 与 MCP 共用；满足 `02` §2.2/§2.5 |
| `cli.mjs` | 把 `buildArtifacts`/`apiIndexCount` 抽到 Service；保留命令行入口 | MCP Adapter 需要复用导出逻辑（`05` §0） |
| `network/collect.mjs` | `apiIndex` 增加 host 维度、过滤扩展请求、产出 API 实体 | 修 `01` §8.2 噪声与跨 host 合并 |
| `export/render.mjs` | 新增三棵树渲染函数；旧函数原样保留 | 同时输出旧 docs 与新 00..06 目录 |
| `skills/web-recon/SKILL.md` | 增量补 L0–L4、五问模板、冲突并存 | 不重写（本轮禁改，未来 v0.2 实施时改） |

### 1.3 需要新增（v0.2 增量，放新文件，不动旧模块）[设计]

| 新增文件（建议） | 职责 | 对应设计 |
|---|---|---|
| `src/core/identity.mjs` | `page_id/api_id/evidence_id` 派生、URL 规范化、查询键归一 | `02` §2.2、§4.1 |
| `src/core/model.mjs` | Page/Function/API/Evidence 实体的构造与校验 | `02` |
| `src/core/evidence.mjs` | 证据生成、三概念字段、冲突并存 | `02` §5、`04` |
| `src/core/trees.mjs` | 三棵树构建（关系分离） | `03` |
| `src/core/scan-service.mjs` | 封装 scan 全流程（CLI/MCP 共用） | `05` §0 |
| `schemas/*.schema.json` | 四实体 + 三棵树的 JSON Schema | `02`/`03` 的可机读契约 |

> 新增文件放在 `src/core/` 与 `schemas/`，**不重组** `browser/inspector/network/discovery/export` 等现有目录。

---

## 2. 数据结构升级清单

| 当前结构 | 升级为 | 兼容方式 |
|---|---|---|
| `pages/P001.json`（扁平） | Page 实体 + 兼容视图 | `build` 同时写新旧两套 |
| `itemId=P001`（序号） | `page_id` 内容派生 + `display_id` 保留 | 兼容视图仍用 `P00X` |
| `network[]`（无 ID） | API 实体 + Network Evidence | 原数组字段保留在兼容视图 |
| `Evidence_Log.md`（伪日志） | 真实 Evidence 索引 | 旧文件保留生成 |
| `System_Tree.md`（混合树） | Page Tree 三关系分离 | 旧文件保留，新增 `01_Page_Tree/` |
| `summary.json`（3 字段） | 加 `scan_id/schema_version/时间/授权范围` | 字段只增不删 |
| 时间混用（epoch/ISO） | 统一 ISO | 兼容视图保留 `at` 原值 |

---

## 3. 能力新增优先级（v0.2 Core 必需）

按依赖顺序，前四项是 v0.2 的硬门槛：

1. **稳定身份**（`identity.mjs`）：没有它，三棵树和证据关联都不可靠。
2. **实体构造**（`model.mjs`）：Page/Function/API/Evidence 四类落盘。
3. **证据三概念**（`evidence.mjs`）：E1–E4 / confidence / verification_status 分离 + 冲突并存。
4. **三棵树**（`trees.mjs`）：关系分离 + Documentation 索引。
5. **Scan Service 抽取**（`scan-service.mjs`）：为 MCP 铺路，但 v0.2 可只做抽取不做 MCP。
6. **Schema 文件**：可机读契约，供校验与 Agent 参考。
7. **demo 端到端复验**：用现有 `examples/demo-app` 验证，不用企业系统。

---

## 4. 兼容性策略

### 4.1 CLI 兼容 [设计]

- `doctor/scan/build/help` 四个命令**原样可用**，参数不删不改。
- `scan` 默认仍写 `out/pages/P00X.json` 与五份旧 Markdown。
- **冻结**：V1 为默认行为；V2 通过 `--schema-version v2` 显式启用并写 `out/v2/`；**不默认双写**（见 `08` §1.1）。现有用户预期不变。

### 4.2 v0.1.1 历史产物兼容 [设计]

- 旧产物**无需迁移即可被读取**：`build` 能对旧 `pages/*.json` 生成旧 docs（现状保持）。
- 若用新模型读取旧产物：用 `display_id=P00X` 映射，`page_id` 从 `url` 现场派生（旧产物无 `page_id`）。
- 不删除、不覆盖用户的 `out/` 目录；新产物写新目录或新字段，旧文件保留。

### 4.3 Schema Version [设计]

- **需要**。所有实体与文档带 `schema_version: "0.2"`（`02`/`03` 已设计）。
- `summary.json` 与文档 frontmatter 都写入版本；Agent 可据此判断能否解析。
- 版本只增不复用；读取方遇未知版本应明确报错而非静默忽略。

### 4.4 迁移脚本 [设计]

- **v0.2 不需要强制迁移脚本**：旧产物保持可读，新扫描写新结构。
- 若未来需要批量升级历史产物，再写独立的 `scripts/migrate-v01-v02.mjs`（只读原文件、写新目录、不覆盖），放入 v0.3 待办。
- 本轮不创建脚本文件。

---

## 5. 版本分工（明确边界）

| 版本 | 范围 | 包含 | 不包含 |
|---|---|---|---|
| **v0.2 Core 必需** | 数据模型 + 三棵树 + 身份 + 证据 | `01`–`04` 的实体与关系；Scan Service 抽取；Schema；demo 复验 | MCP、受控交互、RuoYi 正式部署 |
| **v0.3 MCP** | Adapter | `05` 的 8 个 Tool；异步任务；RuoYi 本地验证 MCP 返回一致性 | 交互能力、报告导出 Tool |
| **v0.4 Agent Workflow** | 高级协作 | `export_report`；受控交互白名单（L3/L4 证据）；多 Agent 编排的**接口约定**（不建框架） | 自研 Agent 框架、Harness |
| **暂时不做** | — | MCP Server 实现、多 Agent 框架、Harness、Playwright 替代、复杂文档管理系统 | — |

**推迟理由**：MCP 只有在"CLI 无法满足 Agent 调用需求"时才实现（长期定位约束）；多 Agent/Harness 无实际代码基础，属过度抽象。

---

## 6. 最小可行的 v0.2 开发顺序

```text
阶段 1  身份与实体（1-2 天级）
  ├─ identity.mjs：page_id/api_id/evidence_id + URL 规范化
  ├─ model.mjs：四实体构造 + 兼容视图
  └─ 单元测试：ID 稳定性、查询归一、跨扫描一致

阶段 2  证据与关系（1-2 天级）
  ├─ evidence.mjs：三概念字段 + 冲突并存
  ├─ runner 调整：失败页占位、discovery 元数据、evidence_refs
  └─ 单元测试：E3 必填、confidence 规则、冲突不覆盖

阶段 3  三棵树与导出（1-2 天级）
  ├─ trees.mjs：menu/route/navigation/business 关系分离
  ├─ render 扩展：V2 写 out/v2/ 00..06 目录；V1 docs 保持默认不变
  └─ 单元测试：去重、关系不混、frontmatter

阶段 4  Service 抽取与复验（1 天级）
  ├─ scan-service.mjs：抽出 cli 逻辑
  ├─ demo-app 端到端 scan
  └─ 验收：node --test tests/、smoke、diff --check、无敏感数据落盘
```

每阶段结束都保持 CLI 可用、测试通过；不一次性大爆炸重构。

---

## 7. 未解决的争议（需在实施前拍板）

1. ~~**双写还是开关**~~ **已冻结**：V1 默认、V2 显式 `--schema-version v2`、不默认双写（见 `08` §1.1）。
2. **`page_id` 算法细节**：hash 路径含查询键名时，是否把键名也纳入身份？`02` §2.2 建议不纳入（只用它区分实例），需确认。
3. ~~**`confidence` 数值 vs 枚举**~~ **已冻结**：枚举 `unknown/low/medium/high`（见 `08` §4.1）。
4. **Scan Service 边界**：抽到什么粒度？过粗则 MCP Tool 不好映射，过细则 CLI 改动大。建议以 `start_scan`/`get_scan_status` 为界（`05`）。
5. **Schema 校验强度**：运行时强校验还是仅文档约定？个人项目建议只做构造时软校验，避免性能与复杂度。
6. **RuoYi 部署是否本轮外执行**：完整栈依赖多，需用户确认是否允许安装 JDK/MySQL/Redis；否则退到 demo + 前端桩。

---

## 8. 结语

v0.2 的本质是**给已经工作的采集器补上数据骨架**：现有十个 `src` 模块几乎都能直接复用，真正的新增集中在身份、模型、证据、树四个新文件。这样既保住 v0.1.1 已验证的 CDP 采集能力和 CLI 体验，又让 WebRecon 从"一堆页面清单"升级为"Agent 可读、可追溯、可分析的结构化勘察结果"。

一句话路线：**先补身份和证据，再长树，最后才谈 MCP。**
