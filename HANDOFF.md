# HANDOFF — 致 Codex（接手 WebRecon v0.1.1 → v0.4）

> 交接时间：2026-11-30
> 交接人：前序 Agent（Trae / WorkBuddy 侧）
> 接手人：Codex
> 本文件是**唯一交接入口**。读完本文即可开工，不需要回溯历史对话。

---

## 0. 一页速览

| 项 | 值 |
|---|---|
| 本地仓库 | `F:\WorkSpace\web-recon` |
| GitHub | https://github.com/Aaron-YuchengZhu/WebRecon |
| 默认分支 | `main` |
| 已发布版本 | `v0.1.0`（tag 指向 `1bd20fa`） |
| 工作区版本 | `package.json` = **0.1.1**（已改代码，**未提交**） |
| 设计阶段产物 | `docs/design/` 9 份（**未提交**，v0.2 设计已冻结） |
| 测试基线 | `node --test tests/` → **39 pass / 0 fail** |
| 冒烟基线 | `node examples/smoke.mjs` → `smoke ok` |
| 运行时 | Node ≥ 18（开发环境 v26），ESM，**零第三方依赖** |
| 许可 | MIT |

当前有三个状态叠加，**顺序不能乱**：

```text
[v0.1.0 已发布] → [v0.1.1 改动未提交] → [v0.2 设计已冻结、代码未实现]
```

你的第一件事不是写 v0.2 代码，而是**先把 v0.1.1 落盘发布**。

---

## 1. 项目定位（一句话）

WebRecon 是 **AI Agent 辅助的 Web 系统勘察工具**：连接已登录浏览器，只读采集页面结构 / 路由 / 菜单 / Network 元数据 / 截图，输出结构化产物供 Agent 做页面与业务流程分析。

它**不登录、不点击、不提交、不理解业务**，只负责取证。

---

## 2. 立即执行：Step 0 —— 提交并发布 v0.1.1

### 2.1 先确认改动是不是都有意为之

```powershell
cd F:\WorkSpace\web-recon
git status --porcelain
git diff --stat
```

当前 25 项改动的构成：

| 类别 | 内容 | 判断 |
|---|---|---|
| 版本 | `package.json` 0.1.0 → 0.1.1 | 保留 |
| 文档重写 | `README.md`（中文化 + 截图参数 + 队列语义）、`docs/Safety.md` | 保留 |
| Skill 合并 | `skills/web-recon/SKILL.md` 重写；`skills/business-flow-analysis/` 删除 | 保留（当前只维护一个 Skill） |
| 功能新增 | 截图落盘（`writeScreenshot` + `--screenshot-max-bytes`）、URL 解析改进、`fsutil`/`runner`/`summarize`/`config` 增强 | 保留 |
| 测试新增 | `tests/fsutil.test.mjs`、`tests/index.js`、config/summarize 用例扩充 | 保留 |
| **删除** | `CONTRIBUTING.md`、`SECURITY.md`、`docs/Architecture.md`、`docs/Getting_Started.md`、`docs/Agent_Integration.md`、`templates/*`（6 份）、旧 `HANDOFF.md` | **需你确认** |

> ⚠️ 上表最后一行的删除是前序会话产生的，**未在设计中说明**。如果确认属于“精简仓库、文档收敛到 README + Safety + 单一 Skill”，就保留删除；如果不是有意为之，先恢复：

```powershell
git checkout -- CONTRIBUTING.md SECURITY.md docs/Architecture.md docs/Getting_Started.md docs/Agent_Integration.md templates/
```

无论保留还是恢复，都要在 commit message 里写明。

### 2.2 验证后提交

```powershell
node --test tests/          # 期望 39 pass
node examples/smoke.mjs     # 期望 smoke ok
git diff --check            # 期望无输出

git add -A
git commit -m "feat(v0.1.1): screenshot capture, stricter redaction, slimmer docs"
git tag -a v0.1.1 -m "WebRecon v0.1.1"
git push origin main
git push origin v0.1.1
```

### 2.3 同时提交设计文档

`docs/design/`（9 份，含权威 `08-Decision_Freeze.md`）当前未被 Git 跟踪。它必须进仓库，后续所有实现以它为唯一依据。

```powershell
git add docs/design
git commit -m "docs(v0.2): freeze architecture decisions and implementation plan"
git push origin main
```

> 若希望设计文档与代码分开追溯，可先提交 `docs/design` 再提交 v0.1.1；顺序不影响正确性。

### 2.4 已知环境坑（先看，省时间）

| 现象 | 原因 | 处理 |
|---|---|---|
| `Unable to create '.git/index.lock': Permission denied` | 沙箱对 `.git` 写入有间歇性限制 | 换到用户自己的终端执行；或用 `git --git-dir=... --work-tree=...` 前先确认无残留 `*.lock` |
| `git config user.name` 写入失败 | 同上 | 用环境变量：`GIT_AUTHOR_NAME=... GIT_AUTHOR_EMAIL=... GIT_COMMITTER_NAME=... GIT_COMMITTER_EMAIL=... git commit ...` |
| `node --test tests/` 在部分 Node 只报 0 用例 | 目录解析差异 | 已加 `tests/index.js` 兼容入口；仍异常时用 `node --test tests/*.test.mjs` |
| Git Bash 下 `--url "/#/x"` 被转成 Windows 路径 | MSYS 路径转换 | 传完整 URL：`--url "http://127.0.0.1:8080/#/dashboard"` |

---

## 3. Step 1 —— 实施 v0.2（Core 实体化）

### 3.1 权威文档

**`docs/design/08-Decision_Freeze.md` 是唯一权威。** 与 `01`–`07` 冲突时以 08 为准（§13 已列出作废表述）。

必须先读的三节：

- §0 五项争议冻结总表
- §2 五实体 JSON 示例（`Page` / `Function` / `API` / `Evidence` / `Relation`）
- §11 分批任务 + §12 每批验收标准

### 3.2 六批实施顺序（不可乱序）

| 批次 | 交付文件（新增） | 核心要求 |
|---|---|---|
| **A 身份与实体** | `src/core/identity.mjs`、`src/core/model.mjs`、`src/core/validate.mjs`、`schemas/*.schema.json` | 五类 ID 由稳定身份派生（**不用 `P00X` 序号**）；`P00X` 降级为 `display_id`；写入严格校验，未知字段进 `_unknown` |
| **B Evidence** | `src/core/evidence.mjs` | `evidence_level`(E1–E4) / `confidence`(枚举) / `verification_status`(五值) **三字段正交**；冲突并存不覆盖；E3 必带 `basis` + `verification_plan`；自动推断 ≤ L2 |
| **C 三棵树** | `src/core/trees.mjs` | Page Tree 四种关系分离；Function 分类默认 `unknown`；Documentation Tree 只存 `entity_refs`，**不复制实体正文** |
| **D Service 抽取** | `src/services/scan-service.mjs` | 从 `cli.mjs` 抽出 scan/build，供 CLI 与未来 MCP 共用；新增 `--schema-version v2`（默认 `v1`） |
| **E 导出与兼容** | V2 写入 `out/v2/{pages,functions,apis,evidence,trees}/` | **不默认双写**；V1 产物路径与字段逐字不变；V1 读取器能把旧 `pages/P00X.json` 映射成 V2 Page |
| **F 复验** | 测试扩充 + 文档同步 | 全量测试、smoke、敏感串 grep 清零、demo 端到端 |

### 3.3 v0.2 的硬红线

1. **不改 V1 行为**：不加参数时，`scan`/`build` 输出与现在逐字一致。
2. **不重写采集器**：`probe.mjs` / `cdp.mjs` / `collect.mjs` 逻辑不动，只在外面套实体层。
3. **不引入第三方依赖**：校验器自研（约百行），不用 Ajv。
4. **`page_id` 不是查询参数**：它是实体主键，禁止出现在 URL/hash/query 中参与身份计算。
5. **未观察到 ≠ 不存在**：E4 只能写“未观察到 X”。

### 3.4 验收命令

```powershell
node --test tests/            # 新增用例必须覆盖 §12 每批条目
node examples/smoke.mjs
git diff --check
# 敏感串扫描（应为 0 命中）
git grep -nE 'Cookie:|Bearer |token=|password=' -- ':!docs' ':!README.md'
```

---

## 4. Step 2 —— v0.3（MCP 适配层）

**只在 v0.2 全部验收通过后开始。**

依据：`docs/design/05-MCP_Interface_Design.md` + `08` §8（八 Tool Schema）。

| # | Tool | 要点 |
|---|---|---|
| 1 | `connect_browser` | 返回 target 列表，不落凭据 |
| 2 | `start_scan` | 异步，返回 `task_id`；参数与 CLI 对齐 |
| 3 | `get_scan_status` | 进度 / 停止 / 失败计数 |
| 4 | `list_pages` | 分页 + 风险筛选 |
| 5 | `get_page_detail` | 单页完整结构 |
| 6 | `list_api_calls` | 端点索引（仅元数据） |
| 7 | `get_site_trees` | 三棵树 |
| 8 | `get_evidence` | 按 `evidence_id` / `relation_id` 取证据链 |

约束：

- MCP 是 **Adapter**，不得反向依赖 Core 内部实现（只依赖 Service 层）。
- 幂等：相同参数重复 `start_scan` 返回同一 `task_id`。
- 只读安全边界沿用 `08` §8.9，不新增写操作 Tool。
- 未实现前，README 不得宣称支持 MCP。

---

## 5. Step 3 —— v0.4（Agent 工作流 + 真实系统验证）

| 任务 | 依据 | 交付 |
|---|---|---|
| RuoYi-Vue3 隔离验证 | `06-RuoYi_Validation_Plan.md`、`08` §10 | `docs/validation/RuoYi_Report.md`（部署结果 + 采集结果 + 7 类量化指标） |
| Agent 工作流 | `08` §9、`04` 五问模板 | 一个可复现的“发现→探测→关联→出报告”端到端示例 |
| 文档树生成 | `03` §5.3、`08` §5.3 | `get_site_trees` 输出中的索引树 |

RuoYi 验证的硬约束：

- 目录隔离：`F:\WorkSpace\web-recon-validation\ruoyi\`（**不在本仓库内**）
- 独立浏览器 profile + 调试端口 `9333` + 独立 `out-ruoyi/`
- **只在 `127.0.0.1` 本地跑，不扫公共演示站**
- 不改本仓库 `package.json`、不向其装依赖
- 部署失败就如实记录并暂停，不要硬凑数据

---

## 6. 代码地图

| 文件 | 职责 | 改动风险 |
|---|---|---|
| `src/cli.mjs` | `doctor` / `scan` / `build` / `help` | 中：v0.2 要把 scan/build 抽到 Service |
| `src/core/config.mjs` | 参数解析（kebab 与 camel 等价）、origin 白名单、预算 | 低：新增 `schemaVersion` 字符串项 |
| `src/core/redact.mjs` | header/query/text 脱敏 + 危险控件识别 | **高**：唯一出口，改动必须补测试 |
| `src/core/fsutil.mjs` | 目录、JSON、JSONL、截图落盘（含 PNG 魔数与体积上限） | 低 |
| `src/browser/cdp.mjs` | CDP 连接、target 选择、navigate/evaluate/截图 | **高**：不要动协议细节 |
| `src/inspector/probe.mjs` | 注入页面的结构探针（字符串形式） | 中：改选择器要同步测试构造数据 |
| `src/inspector/summarize.mjs` | 结构摘要 + 风险 A/B/C 分级 | 中：分级规则变化会影响既有产物的风险列 |
| `src/discovery/menus.mjs` | 菜单树 + Mermaid | 低 |
| `src/network/collect.mjs` | 被动网络元数据、API 索引、shape 推断 | **高**：不得保存响应体 |
| `src/crawler/runner.mjs` | 队列、续跑、STOP、重试、链接与菜单入队 | 中 |
| `src/export/render.mjs` | Markdown/Mermaid 渲染（纯函数，不做 IO） | 低：v0.2 新增 V2 渲染器时保持纯函数 |

约定：

- ESM；新增依赖须在 PR 说明理由（默认拒绝）。
- 渲染器纯函数；IO 只出现在 `fsutil.mjs` 与 CLI/Service。
- 探针是字符串注入，改完必须跑 `tests/summarize.test.mjs` 与 `examples/smoke.mjs`。

---

## 7. 七条硬约束（违反即回退）

1. **禁止**把 `F:\WorkSpace\enterprise-web-reverse`（企业逆向私有项目）的任何内容带入本仓库：文档、截图、JSON、字段名、系统名、接口路径一律不得出现。
2. **禁止**在示例/测试/注释中使用真实公司、客户、人名、内网 IP、真实接口与业务枚举。
3. 危险控件（新增/编辑/删除/提交/审批/导入/上传/付款…）**只能识别，不能点击**；新增写能力必须默认关闭并显式开关。
4. 不得宣称“只读 = 绝对安全”。页面自身副作用与人工点击无法被工具阻止。
5. 响应体、Cookie、Token、密码**不落盘**；`redact.mjs` 是唯一脱敏出口。
6. 截图**未脱敏**，必须按敏感产物处理，不得提交到仓库。
7. 证据分级 E1–E4 不得混用；E3 不得写成事实；D1（业务口述）不得升级为 E2。

---

## 8. 提交与发布规范

```text
feat(scope): ...     新能力
fix(scope): ...      缺陷修复
docs(scope): ...     文档
test(scope): ...     测试
refactor(scope): ... 不改行为的重构
```

- 每个版本一个 tag：`v0.1.1` → `v0.2.0` → `v0.3.0` → `v0.4.0`。
- 发布前必须：全量测试通过 + smoke 通过 + 敏感串扫描清零 + `git diff --check` 无输出。
- 不 force-push，不改写 `main` 历史。
- GitHub Release 需人工在网页端创建（本机无 `gh` CLI）。

---

## 9. 当前基线（可直接对照）

```text
提交历史（远程 main）
  1bd20fa  chore: merge remote initial commit      ← v0.1.0
  912f1c7  docs: add handoff notes and roadmap
  a6f7874  feat: initial WebRecon toolkit

远程 refs
  refs/heads/main   = 1bd20fa
  refs/tags/v0.1.0  = 1bd20fa

本地工作区
  package.json 0.1.1，25 项改动未提交
  docs/design/ 9 份未跟踪
  node --test tests/ → 39 pass
  node examples/smoke.mjs → smoke ok
```

---

## 10. 不要做

- 不要重写采集核心（`cdp.mjs` / `probe.mjs` / `collect.mjs`）。
- 不要在 v0.2 阶段实现 MCP、`export_report` 或受控交互（`08` §11 明确排除）。
- 不要重组 `src/` 目录结构。
- 不要为了让示例“看起来完整”而编造页面结构或业务流程。
- 不要把设计文档里的 `[新增设计]` 当成已实现能力写进 README。
- 不要删除 `docs/design/`——它是 v0.2 的决策依据。

---

## 11. 接手自检（30 秒）

```powershell
cd F:\WorkSpace\web-recon
node --version                 # ≥ 18
node --test tests/             # 39 pass
node examples/smoke.mjs        # smoke ok
git log --oneline -3           # 应为 1bd20fa 开头
```

四项都对，说明环境正常，从 **Step 0** 开始。
