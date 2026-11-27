# HANDOFF — WebRecon v0.1

> 交接对象：WorkBuddy / DSH 或其他接手 Agent
> 交接日期：2026-11-27
> 版本：**v0.1.0**

## 1. 项目位置与地址

| 项 | 值 |
|---|---|
| 本地仓库 | `F:\WorkSpace\web-recon` |
| GitHub | https://github.com/Aaron-YuchengZhu/WebRecon |
| 默认分支 | `main` |
| 当前版本 | `v0.1.0`（tag） |
| 运行环境 | Node.js ≥ 18（开发时为 v26），ESM，**零第三方运行依赖** |
| 许可 | MIT |

关联（**不要混用**）：企业逆向项目在 `F:\WorkSpace\enterprise-web-reverse`，是其私有分析交付，**不属于本仓库**，不得复制任何内容进本仓库。

## 2. 这个项目是什么

Agent 辅助的 Web 应用逆向工具：通过受控、只读的浏览器探索，产出页面清单、API 元数据、Mermaid 系统树、证据日志等文档。

核心设计：**结构是事实，行为不猜测**；危险控件只识别不点击；所有输出区分 E1（浏览器事实）/ E2（后端事实）/ E3（推测）/ E4（无证据）。

## 3. 当前已实现（v0.1）

| 模块 | 文件 | 状态 |
|---|---|---|
| CDP 连接与 target 选择 | `src/browser/cdp.mjs` | ✅ |
| 页面结构探针（表/字段/按钮/菜单/弹窗） | `src/inspector/probe.mjs` | ✅ |
| 摘要与风险分级 A/B/C | `src/inspector/summarize.mjs` | ✅ |
| 菜单树 + Mermaid | `src/discovery/menus.mjs` | ✅ |
| 网络元数据采集（不存响应体）+ API 索引 | `src/network/collect.mjs` | ✅ |
| 受限爬取、队列续跑、重试、STOP | `src/crawler/runner.mjs` | ✅ |
| Markdown/Mermaid 导出 | `src/export/render.mjs` | ✅ |
| 配置（origin 白名单、预算）与脱敏 | `src/core/config.mjs`、`src/core/redact.mjs` | ✅ |
| CLI（doctor / scan / build / help） | `src/cli.mjs` | ✅ |
| Agent Skills | `skills/web-recon/`、`skills/business-flow-analysis/` | ✅ |
| 文档模板 6 份 | `templates/` | ✅ |
| 文档 4 份 | `docs/` | ✅ |
| 虚构 demo 站 | `examples/demo-app/` | ✅ |
| 示例输出 | `examples/sample-output/` | ✅ |
| 单元测试 | `tests/`（32 例） | ✅ 全通过 |

### 已验证结果（真实运行）

对自建 demo（`http://127.0.0.1:8080`）执行 `scan`：

- 自动发现 6 条 SPA 路由 + 6 条详情链接；
- 风险判定：`/#/users`、`/#/items` → C（含新增/编辑/删除）；`/#/orders`、`/#/settings` → B；仪表盘/详情 → A；
- C 级页面仅采集结构并置为 `needs_review`，未点击；
- 输出 `System_Tree.md`、`API_Inventory.md`、`Coverage_Report.md`、`Evidence_Log.md`、逐页 MD；
- `node --test tests/` → 32 pass；`node examples/smoke.mjs` → 7 checks pass。

## 4. 常用命令

```bash
# 测试
node --test tests/

# 连通性
node src/cli.mjs doctor --port 9222

# 启动 demo（另开终端）
node examples/demo-app/serve.mjs

# 探索（示例）
node src/cli.mjs scan \
  --allow-origin http://127.0.0.1:8080 \
  --url "/#/dashboard" \
  --max-pages 8 \
  --out ./out

# 从已采集数据重建文档
node src/cli.mjs build --out ./out
```

启动浏览器（独立 profile，避免污染个人配置）：

```bash
chrome --remote-debugging-port=9222 --user-data-dir=/tmp/web-recon-profile
```

## 5. 交接后待办（按优先级）

| # | 任务 | 验收标准 | 备注 |
|---|---|---|---|
| 1 | 截图落盘 | `--screenshot` 为真时在 `out/screenshots/P001.png` 生成 PNG，并默认对截图文件做尺寸上限保护 | 已预留参数，未实现 `fs.writeFile` |
| 2 | history 路由支持 | 对使用 `history.pushState` 的应用，能通过 `Page.navigate` + 链接发现至少 3 条路由 | 当前以 hash 路由为主 |
| 3 | POST/PUT/DELETE 只记元数据 | 默认不触发写请求，但若页面自身发起，仍记录 method/path/status，且不含 body | 与 `saveBodies` 开关解耦 |
| 4 | MCP / Playwright 后端骨架 | 新增 `src/browser/<backend>.mjs`，实现 `connect/navigate/evaluate/on` 四个方法，CLI 可通过 `--backend` 切换 | 只要求骨架可加载，不要求全功能 |
| 5 | CI | GitHub Actions 跑 `node --test tests/` 与 `node examples/smoke.mjs`，Node 18/20/22 矩阵 | 无外部依赖，构建很快 |
| 6 | 冒烟脚本增强 | 用 demo 跑一次真实 E2E（需 CI 内可用 Chromium 时），断言至少 4 页、2 个 C 级 | 可标记为可选 job |
| 7 | 发布准备 | `npm pack --dry-run` 文件清单正确；`files` 字段不含 `out/`、`.git` | 包名可能已被占用，发布前先 `npm view web-recon` |

## 6. 硬约束（接手必须遵守）

1. **禁止**把 `F:\WorkSpace\enterprise-web-reverse` 的任何内容（文档、截图、JSON、字段名、系统名）复制进本仓库。
2. **禁止**在示例、测试、注释中使用真实公司/客户/人名、内网 IP、真实接口路径与业务枚举。
3. 危险控件（新增/编辑/删除/提交/审批/导入/上传/付款…）**只能识别，不能点击**；新增写操作能力必须默认关闭。
4. 任何“只读”描述不得宣称绝对安全；页面自身副作用与人工操作无法被工具阻止。
5. 响应体、Cookie、Token、密码一律不落盘；`redact.mjs` 是唯一出口。
6. 新增能力若涉及写操作，必须提供显式开关 + 文档警告 + 测试覆盖。

## 7. 代码约定

- ESM，Node 内置模块优先，新增依赖需在 PR 中说明理由。
- 渲染器（`src/export/`）只做纯函数转换，不做 IO；IO 集中在 `src/core/fsutil.mjs` 与 CLI。
- 探针（`src/inspector/probe.mjs`）以字符串形式注入页面，修改后需同步更新 `tests/` 的构造数据。
- 参数解析同时接受 `--max-pages` 与 `--maxPages`（`config.mjs` 内做 kebab→camel 归一）。

## 8. 已知问题 / 限制

| 项 | 说明 |
|---|---|
| hash 链接 vs 按钮导航 | 无 `href` 的菜单按钮无法在只读模式下发现，属设计取舍 |
| 每页表格计数 | `counts.columns` 为跨表去重后的列名总数，不是单表列数 |
| 详情页 URL 参数 | `?id=1..6` 会被视为不同页面，受 `--max-pages` 约束 |
| 截图 | 参数存在但未实现落盘 |
| Windows | 开发环境为 Windows PowerShell，路径分隔符已用 `node:path` 处理 |

## 9. 发布与凭据

- 仓库由用户本人推送权限控制；**交接文档中不包含任何 token、密码、SSH key**。
- 推送方式（HTTPS）：`git push -u origin main`，凭据由本机 Git Credential Manager 或 PAT 提供。
- 打标签：`git tag -a v0.1.0 -m "WebRecon v0.1" && git push origin v0.1.0`。

## 10. 接手第一步

```bash
cd F:\WorkSpace\web-recon
node --version          # 需 >= 18
node --test tests/      # 应 32 通过
node examples/smoke.mjs # 应输出 smoke ok
```

然后按 §5 第 1 项开始；每完成一项更新本文件的“当前已实现”表与版本号。
