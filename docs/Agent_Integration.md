# Agent 集成指南

`web-recon` 的输出（结构化 JSON + Markdown/Mermaid 清单）就是给 Agent 用的"可审阅证据"。本文说明如何把它封装为 Skill、Agent 的典型工作流，以及必须遵守的证据分级。

## 1. 本工具在 Agent 体系中的位置

Agent 负责**决策与编排**（何时扫描、扫描哪里、如何归纳），`web-recon` 负责**取证**（只读采集页面结构与网络元数据）。两者通过文件系统解耦：

```
Agent  ──调用 CLI──▶  web-recon  ──写入──▶  out/*.json, out/docs/*.md
  ▲                                              │
  └────────────── 读取产物做归纳 ◀────────────────┘
```

这样设计的好处：Agent 不需要解析页面，也不直接操作浏览器；所有事实都落在磁盘上，可复现、可审计、可人工复核。

## 2. Skill 描述文件

仓库在 `skills/` 下提供两个 Skill 描述文件（`skills/<name>/SKILL.md`）。它们只声明"何时使用、如何使用、边界在哪"，**不包含可执行脚本**；实际动作由 Agent 调用 `node src/cli.mjs …` 完成。

### 2.1 `skills/web-recon/SKILL.md`

- **用途**：让 Agent 具备"对现有 Web 应用做只读结构摸底"的能力——连通性自检、受限扫描、导出页面/菜单/API 清单。
- **触发条件**（任一满足即可）：
  - 用户要求"梳理/盘点某个现有的 Web 系统有哪些页面、菜单、表单、接口"。
  - 用户提供了已开启调试端口的浏览器信息（`127.0.0.1:<port>`）与目标 origin，要求"扫一下"。
  - 需要为后续分析（如业务流程分析、文档编写）准备一份结构基线。
- **前置条件**：目标系统已获授权；浏览器使用独立 `--user-data-dir` 启动；`--allow-origin` 已明确。
- **最低能力要求**：能执行 `doctor` / `scan` / `build` 三条命令；能读取 `out/queue.json` 与 `out/docs/*.md`。
- **硬性约束**：只读；不得点击写操作控件；跨 origin 一律不访问；命中风险 C 的页面只做人工复核（不自行继续）。

### 2.2 `skills/business-flow-analysis/SKILL.md`

- **用途**：在已有结构清单的基础上，帮助 Agent 归纳"可能的业务流程与数据关系"，并明确区分事实与推测。该 Skill **只做分析**：不驱动浏览器，也不调用任何接口。
- **触发条件**（任一满足即可）：
  - 已经完成一次 `web-recon` 扫描，用户要求"分析业务流程 / 数据流向 / 页面之间的关系"。
  - 用户给出 `out/docs/System_Tree.md`、`out/docs/API_Inventory.md` 等产物，要求"解释并整理成文档"。
  - 需要产出业务流程图（Mermaid）或业务流程说明文档。
- **输入**：`out/docs/` 下的清单与单页文档、`out/pages/*.json`；可选的模板（见 `templates/business-flow.md`）。
- **输出**：带证据等级的流程描述与 Mermaid 图；未知项显式标注，不填补想象。
- **硬性约束**：不得把推测写成事实；不得为了"补全流程"而调用接口或执行写操作；菜单/字段的相似性只能作为线索。来自业务方口述的信息（该 Skill 中标记为 **D1**）属于"业务陈述"，未经技术证据不得升级为 E1/E2。

> 这两个 Skill 的边界互补：`web-recon` 只"取证"，`business-flow-analysis` 只"解读证据"。不要让同一个 Skill 既采集又下结论。

## 3. Agent 工作流示例

以"摸清一个通用后台（示例 origin：`http://127.0.0.1:8080`）"为例：

```text
① 发现（Discover）
   - 确认浏览器调试端口可用
   - 运行 doctor，拿到 target 列表
   - 运行 scan，起点为入口路由，预算 5 页 / 5 分钟
   - 读取 out/queue.json，确认 explored / restricted / needs_review 分布

② 探测（Probe）
   - 若存在 needs_review 或 restricted 项，记录原因，不自动继续
   - 若发现新菜单层级未覆盖，由人工在浏览器中展开后，再指定该路由做一次小范围 scan
   - 如需更细字段信息，直接读取对应 out/pages/P00X.json

③ 导出（Export）
   - 运行 build，生成 out/docs/System_Tree.md / API_Inventory.md / Coverage_Report.md
   - 按 templates/ 把清单整理成可交付文档（页面清单、接口清单、页面树）
   - 在文档中保留每个结论的证据等级

④ 人工确认（Human Confirm）
   - 由人复核风险 B/C 页面的按钮语义、流程推测与未知项
   - 确认后把 E3 推测改为已证实（提供来源），或保留为"待验证"
   - 未获确认的内容不得进入最终文档的"事实"章节
```

对应的命令行骨架：

```bash
node src/cli.mjs doctor --port 9222
node src/cli.mjs scan \
  --allow-origin http://127.0.0.1:8080 \
  --url "/#/dashboard" \
  --maxPages 5 \
  --maxRuntimeMs 300000 \
  --out ./out
node src/cli.mjs build --out ./out
```

## 4. 证据分级（Agent 必须遵守）

任何写进交付物的结论，都必须标注证据等级：

| 等级 | 名称 | 含义 | 可接受来源 |
|---|---|---|---|
| **E1** | 浏览器事实 | 由只读探针在页面上直接观察到的结构 | `out/pages/*.json`、`out/docs/*.md` 中的字段/表格/按钮/菜单/请求元数据 |
| **E2** | 后端事实 | 由被授权方提供、或来自可核验的后端契约（如接口文档、代码、日志） | 授权范围内的文档、代码仓库、管理员确认 |
| **E3** | 推测 | 基于结构相似性、命名习惯、出现顺序做出的合理推断 | 必须写明"推测依据"，并列出待验证点 |
| **E4** | 无证据 | 未观察、未验证，且无依据 | 只能标记为"未知"，不得展开描写 |

规则（硬性）：

1. **不得把 E3 写成事实**。推测必须使用"可能 / 推测 / 待验证"等措辞，并给出验证方式（例如"需查看响应体"或"需业务方确认"）。
2. 没有证据的内容标为 **E4 / 未知**，禁止用常识"脑补"字段含义、状态枚举或流程分支。
3. 页面之间的连线若仅基于"共享列名"或"菜单相邻"，只能写 E3，且注明 `Shared column names are a hint, not proof of a shared data source` 的含义。
4. 接口的**业务语义**（它做什么）通常是 E3；接口的**存在与形状**（方法、路径、状态码）是 E1。
5. 当结论依赖 E2 时，必须记录来源（谁、哪份文档），否则降级为 E3。
6. 最终交付前，每一条 E1/E2 都应可回溯到具体产物文件或授权资料。

## 5. 输出模板

交付文档时建议使用仓库内的模板（含占位符，可直接复制）：

- `templates/page-inventory.md`：页面清单（含证据等级、未知项）
- `templates/api-inventory.md`：接口清单
- `templates/page-tree.md`：页面树 / 菜单树
- `templates/business-flow.md`：业务流程（含 E1–E4 证据列）
- `templates/evidence-log.md`：证据日志
- `templates/documentation-tree.md`：文档目录规划

## 6. 反模式（不要这样做）

- 让 Agent 扫描完成后直接"总结业务逻辑"而不做人工确认。
- 把 `System_Tree.md` 里的"页面关系（inferred）"当成真实跳转关系。
- 为了确认某个按钮的行为而去点击它。
- 把带有真实登录态/个人信息的扫描产物上传到外部服务或提交到公开仓库。

## 7. 相关文档

- 安装与命令：`docs/Getting_Started.md`
- 安全边界：`docs/Safety.md`
- 架构与扩展点：`docs/Architecture.md`
