# 06 — RuoYi-Vue3 验证方案

> **冻结声明**：`08-Decision_Freeze.md` §10 已冻结隔离测试环境要求（独立目录/profile/out、先验证部署、不扫公共站）；`verification_status` 用新五值。
> **本文是测试方案设计。本阶段没有部署 RuoYi、没有运行扫描、没有引入任何依赖。**
> 目标：用公开开源后台系统验证 WebRecon v0.2 的页面发现、路由去重、三棵树、证据关联和 Agent 分析能力。
> 事实来源标注：**[已核验]** = 本次通过 GitHub 页面 / README / GitHub API 读取；**[待验证]** = 需实际部署后确认；**[约定]** = 本方案的设计决定。

---

## 0. 为什么选 RuoYi-Vue3 [已核验]

| 检查项 | 结果 | 来源 |
|---|---|---|
| 仓库是否真实存在 | 是，`https://github.com/yangzongzhuan/RuoYi-Vue3` | GitHub API `id=433037416` |
| 是否官方/主仓库 | `fork: false`；描述含"(RuoYi)官方仓库" | API + 仓库标题 |
| 当前版本 | v3.9.2 | README 标题 |
| 技术栈（前端） | Vue 3 + Vite + Element Plus + Pinia + Vue Router 4 | README「版本对比」表 + 仓库 topics |
| 语言 | Vue | API `language: Vue` |
| License | **MIT**，`Copyright (c) 2018 RuoYi` | LICENSE 原文 + API `license.spdx_id: MIT` |
| 维护状态 | 活跃：`archived:false`、`disabled:false`、`pushed_at 2026-11-25`、创建于 2021-11-29 | GitHub API |
| 社区规模 | 6823 stars / 2515 forks / 7 open issues | GitHub API（读取当日） |
| 默认分支 | `master` | API |
| 是否需要后端 | **是**。配套 `RuoYi-Vue`（Gitee）或 `RuoYi-Vue-fast`（GitCode），Spring Boot + Spring Security + JWT | README「平台简介」 |
| 是否可离线/本地 | 前端可本地 `yarn dev`；**完整功能需本地后端 + MySQL + Redis** | README 运行命令 + 后端描述 |
| 演示账号（公开站） | `admin/admin123`，演示站 `http://vue.ruoyi.vip` | README |

结论：仓库真实、活跃、MIT 授权、技术栈与 WebRecon 已验证能力匹配（Element Plus 表单/表格探针在 demo 站已跑通）。**但它是前后端分离系统，本地验证必须同时起后端，部署成本不可忽视。**

### 安全与合规约束 [约定]

- **不扫描公共演示站** `vue.ruoyi.vip`：那是第三方系统，无授权、数据非虚构。
- **只用本地部署 + 虚构数据**：账号用 RuoYi 官方默认 seed 数据，不含任何真实业务数据。
- **只读采集**：不点击新增/删除/提交，不触发审批；登录一次后可只做导航采集。
- **本阶段不执行**：不 clone、不装依赖、不起 Java/MySQL/Redis。以下为可执行方案，待用户批准后再做。

---

## 1. 部署路径评估 [待验证 / 约定]

### 1.1 两条路径

| 路径 | 组成 | 优点 | 代价 | 建议 |
|---|---|---|---|---|
| **A. 完整栈** | RuoYi-Vue3 前端 + RuoYi-Vue 后端 + MySQL + Redis | 真实动态路由、真实 API、菜单来自后端 | 需 JDK、Maven、MySQL、Redis；初始化 SQL；依赖多 | 推荐做**正式验证** |
| **B. 前端桩** | 仅 RuoYi-Vue3 前端 + mock 数据/代理 | 只装 Node，起 `yarn dev` 快 | 无真实后端，登录后菜单/接口可能拿不到；验证价值有限 | 仅做**探针兼容性预检** |

### 1.2 推荐做法

1. **先做 B（可选，10 分钟级）**：只验证 Element Plus 表格/表单/弹窗探针能否正确解析 RuoYi 页面结构，不追求登录。
2. **再做 A（正式）**：本地完整栈，用虚构数据，验证完整链路。
3. 若 A 的部署成本过高（缺 JDK/MySQL/Redis 或不允许装），**如实记录阻塞**，退到 B 并把"动态路由 / Network API / 权限差异"标为未验证，不强行下结论。

### 1.3 部署检查清单 [待验证]

```text
[ ] JDK 8+ / 17（按后端版本要求确认）
[ ] Maven
[ ] MySQL 5.7+ 或 8.0，导入 RuoYi 官方 SQL（虚构 seed 数据）
[ ] Redis，本地启动
[ ] Node.js（WebRecon 要求 ≥18；前端按 README 要求）
[ ] yarn（或用 npm 替代，需确认 lockfile 兼容）
[ ] 前端 vite.config 中代理指向本地后端地址
[ ] 浏览器独立 profile + 调试端口（如 9333），不复用企业配置
```

> 以上版本要求为**待验证项**，以实际仓库 `pom.xml` / `package.json` / 官方文档为准，本方案不臆断具体版本号。

---

## 2. 测试范围与用例

### 2.1 范围（对应任务要求的 11 项）

| # | 测试项 | 验证方法 | 通过条件 |
|---|---|---|---|
| 1 | 登录后菜单发现 | 本地登录 admin，scan 起始路由为首页 | `menuItems` 捕获到左侧菜单；Page Tree `menu_hierarchy` 有节点 |
| 2 | 动态路由发现 | 登录前后对比 scan；不同角色账号对比（可选） | 登录后发现的路由数 > 登录前；路由来自后端菜单接口 |
| 3 | 用户管理页 | 导航 `#/system/user` | 表格列、搜索字段、分页、行按钮被捕获 |
| 4 | 角色管理页 | 导航 `#/system/role` | 同上；关联角色菜单树的结构 |
| 5 | 菜单管理页 | 导航 `#/system/menu` | 树形表格结构被记录（若探针不支持树表格，记为缺口） |
| 6 | 表格/表单/搜索/分页 | 逐页检查 `components` | `tables/fields/pagination` 字段非空且语义正确 |
| 7 | Network API 元数据 | 检查 `network[]` 与 API 实体 | 捕获到 `GET /system/user/list` 类请求；有 status/mimeType/durationMs；无响应体 |
| 8 | 页面跳转关系 | 检查 `observed_navigation` | 从列表页的"查看/编辑"链接能关联到详情/弹窗 |
| 9 | 三棵树生成 | 检查 `get_site_trees` / `out/docs/00..06` | Page/Function/Documentation 三棵树结构完整 |
| 10 | 证据关联 | 检查 Function→API 关联 | 关联默认 E3/L1，有 `basis` 与 `verification_plan`，无越级"触发"断言 |
| 11 | Agent 阅读分析 | 加载 Skill，让 Agent 基于产物出报告 | 报告每条结论带 E1–E4，无无证据推断 |

### 2.2 关键验证点：RuoYi 的"难度加成"

RuoYi 比 demo-app 更真实，正好能验证 v0.2 的几个设计点：

| 特性 | 对 WebRecon 的考验 | 对应设计 |
|---|---|---|
| 动态路由（后端下发菜单生成路由） | 菜单 ≠ 静态路由；需区分 menu/route/visited | `02` §2.4、`03` §1.1 |
| 按钮级权限（如 `system:user:remove`） | 按钮存在 ≠ 有权限执行 | `02` §3.3 observation 四级 |
| Element Plus 表格嵌套/树表格 | 探针 `tables[].headers` 是否够用 | `01` §1.2、`02` §2.2 components |
| 弹窗表单（新增/编辑共用） | 弹窗内字段归属 | `03` §2.4 弹窗节点 |
| 大量 XHR（列表/字典/缓存） | 扩展请求过滤、host 区分、多页关联 | `02` §4.2、`05` §2.6 |
| `token` 头（JWT） | 脱敏是否生效 | `redactHeaders` / `01` 第 2 节 |

---

## 3. 验收标准（量化）

### 3.1 页面发现准确性

| 指标 | 标准 |
|---|---|
| 菜单项发现率 | 已访问页面中，`menuItems` 数量 ≥ 实际可见菜单项的 90%（人工核对一次） |
| 页面落盘率 | 所有 `explored` 页都有 `out/pages/*.json`；`visit_failed` 页也有占位记录（`02` §2.5） |
| 误发现 | 无跨 origin 页面、无 `chrome-extension://` 页面 |

### 3.2 路由去重准确性

| 指标 | 标准 |
|---|---|
| 查询参数 | 同一路径不同查询（如详情 `?id=1/2`）归为同一 `page_id`，多实例（`02` §2.2） |
| hash 保留 | `route.path` 保留完整 hash，不丢失（符合真实行为，见 `01` §1.1） |
| 菜单重复 | 同名同 href 菜单项在 Page Tree 中不重复（`menus.mjs:15` 已去重） |
| 稳定性 | 同一 URL 两次扫描得到相同 `page_id`（内容派生 ID 生效） |

### 3.3 Function Tree 合理性

| 指标 | 标准 |
|---|---|
| 入口覆盖 | 用户管理页的搜索/新增/编辑/删除/分页按钮至少被识别为 Function 入口 |
| 分类诚实 | Core 初值 `function_type=unknown`；任何具体分类都带 E3 + `basis` |
| 不越级 | 无"删除按钮→已执行删除"的断言（`04` §2.1） |

### 3.4 API 与页面关联质量

| 指标 | 标准 |
|---|---|
| 元数据完整 | 每个捕获请求有 method/url/status/type/durationMs；敏感头为 `***` |
| 无响应体 | 产物中搜不到响应 JSON 正文；`postDataShape` 只有键名 |
| 关联默认推断 | Function→API 关联标 `co_occurrence` / E3 / L1，不写 `triggers` |
| 噪声过滤 | 扩展请求不进入 API 清单 |

### 3.5 Evidence 可追溯性

| 指标 | 标准 |
|---|---|
| 结论可回溯 | 每条 E1 结论能指向具体 `out/pages/P00X.json` 字段或 `docs` 文件 |
| 三概念分离 | 报告中 `evidence_level`、`confidence`、`verification_status` 不混用（`02` §5.1） |
| 截图标注 | 报告注明截图未脱敏，按敏感产物处理 |

### 3.6 未知项识别能力

| 指标 | 标准 |
|---|---|
| UNKNOWN 节点 | 按钮实际行为、业务规则、权限逻辑若无 E2，标 E4/UNKNOWN |
| 不补全 | 不凭"用户管理"名称臆断字段含义或状态枚举 |
| 待确认清单 | `06_Open_Issues` 列出至少 5 个需业务方/IT 确认的问题 |

### 3.7 Agent 无证据推断检查

| 指标 | 标准 |
|---|---|
| 等级标注率 | 报告中每条结论 100% 带 E1–E4 |
| E3 依据率 | 100% 的 E3 有 `basis` 与 `verification_plan` |
| 越级断言 | 0 条把 E3 写成 E1/E2 的断言 |
| 人工核验标记 | 无 `verified_by` 却写 `human_confirmed` = 0 条 |

---

## 4. 执行步骤（待批准后在 v0.2/v0.3 阶段执行）

```text
1. 按 §1.3 准备本地完整栈（A 路径），记录实际版本与命令
2. 启动前端 + 后端，确认 http://127.0.0.1:<port> 可访问
3. 用虚构账号 admin 登录一次（本地 seed 数据）
4. 启动独立调试浏览器：
   msedge --remote-debugging-port=9333 --remote-allow-origins=* \
          --user-data-dir=<local-temp-profile> http://127.0.0.1:<port>
5. node src/cli.mjs doctor --port 9333
6. node src/cli.mjs scan --port 9333 --allow-origin http://127.0.0.1:<port> \
     --url "/#/index" --max-pages 12 --screenshot --out ./out-ruoyi
   （Git Bash 下 --url 用完整 URL，见 SKILL.md §4）
7. 检查产物：pages/*.json、docs/00..06、三棵树、API 清单、Evidence
8. 加载 Skill，让 Agent 基于 ./out-ruoyi 出分析报告
9. 按 §3 验收标准逐项打分，缺口写入 06_Open_Issues
10. 产物仅本地保存，不上传、不提交到公开仓库
```

---

## 5. 风险与规避 [约定]

| 风险 | 规避 |
|---|---|
| 完整栈部署复杂、依赖多 | 先做路径 B 预检；A 受阻则如实记录，不强行验证 |
| 本地 seed 数据仍含默认密码 | 只在本地回环使用，产物不分享 |
| 登录态 token 被写入产物 | `redactHeaders` 已处理；验收时 grep `Authorization`/`Cookie`/`eyJ` 确认 |
| 扫描触发写请求（如在线用户轮询） | 保持只读；导航本身可能有副作用（`Safety.md` §5），在测试环境进行 |
| 误扫到公共演示站 | 全程只用 `127.0.0.1:<port>`；`--allow-origin` 锁定本地 |
| Agent 报告带真实数据外发 | 约定报告只本地保存；上传前人工脱敏复核 |

---

## 6. 尚未验证的结论（明确列出）

以下均为 **[待验证]**，本阶段未执行：
- RuoYi-Vue3 各版本的具体 JDK/Node/MySQL/Redis 版本要求
- 前端代理配置是否开箱可用
- 动态路由在 scan 中能否被完整发现
- 树形表格（菜单管理）的探针解析质量
- 按钮权限标识是否能被采集（当前探针不读权限标识，预期不能）
- 三棵树在真实复杂系统上的噪声水平
- Agent 分析报告在真实产物上的表现

---

## 7. 与后续版本的关系

- **v0.2**：用 demo-app 验证核心数据模型与三棵树（本方案 §2 的部分条目可先在 demo 上跑）。
- **v0.3**：MCP Adapter 完成后，用 RuoYi 本地栈验证 `get_site_trees` / `get_evidence` 等 Tool 返回一致性。
- **v0.4**：如需验证受控交互（点击后抓包升级 L3/L4 关联），在 RuoYi 测试环境单独授权后进行，本文不涉及。
