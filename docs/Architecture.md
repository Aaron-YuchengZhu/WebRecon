# 架构说明

本文说明 `web-recon` 的模块分层、数据流、队列状态机与扩展点，并明确"只读探索"的边界。

## 1. 定位与边界

`web-recon` 通过 Chrome DevTools Protocol（CDP）连接一个**已启动调试端口**的浏览器，在不发起写操作的前提下，采集现有 Web 应用的页面结构与网络元数据，输出可审阅的 Markdown / Mermaid 清单。

边界（与 `docs/Safety.md` 一致）：

- 允许：导航到已白名单的 origin、读取 DOM 与可见文本、记录请求/响应**元数据**。
- 禁止：点击会触发写操作的控件、提交表单、上传文件、调用未知接口、绕过鉴权。
- 本工具**不**执行任何业务动作，只描述观察到的结构。

## 2. 模块分层

源码位于 `src/`，零第三方依赖（Node 18+ 原生 `fetch` / `WebSocket` / `node:test`）。

| 层 | 目录 / 文件 | 职责 | 是否产生副作用 |
|---|---|---|---|
| core | `src/core/config.mjs` | 参数解析、默认值、origin 白名单校验 | 否 |
| core | `src/core/redact.mjs` | 敏感头/查询参数/文本脱敏，危险控件标签识别 | 否 |
| core | `src/core/fsutil.mjs` | 输出目录、JSON/JSONL 读写 | 仅本地写文件 |
| browser | `src/browser/cdp.mjs` | CDP 目标发现、WebSocket 客户端、导航与求值 | 仅导航/读取 |
| inspector | `src/inspector/probe.mjs` | 页内结构探针（表格、字段、按钮、链接、菜单） | 否 |
| inspector | `src/inspector/summarize.mjs` | 归一化摘要、计数与风险分级 | 否 |
| discovery | `src/discovery/menus.mjs` | 由 DOM 菜单项构建菜单树、输出 Mermaid | 否 |
| network | `src/network/collect.mjs` | 被动采集请求元数据、API 索引、载荷形状 | 否（不保存响应体） |
| crawler | `src/crawler/runner.mjs` | 持久化队列、预算控制、逐页探索 | 仅导航/本地写文件 |
| export | `src/export/render.mjs` | 页面/系统树/API/覆盖度/证据日志的 Markdown 渲染 | 仅本地写文件 |

分层原则：`browser` 只负责"拿到页面原始数据"，`inspector` 只负责"把原始数据变成结构化摘要"，`export` 只负责"把摘要变成文档"。任何一层都不应直接发起业务请求。

## 3. 数据流

主链路：**CDP → probe → summarize → export**，网络元数据旁路采集并在脱敏后进入同一份页面 JSON。

```mermaid
flowchart LR
  CH["Chrome / Edge<br/>独立 user-data-dir"] -->|"CDP over WebSocket"| CDP["browser/cdp.mjs"]
  CDP -->|"Runtime.evaluate"| PR["inspector/probe.mjs<br/>DOM 结构探针"]
  CDP -->|"Network.* 事件"| NC["network/collect.mjs<br/>元数据采集"]
  NC -->|"headers / query"| RD["core/redact.mjs<br/>脱敏"]
  PR --> SM["inspector/summarize.mjs<br/>计数 + 风险分级"]
  SM --> Q["crawler/runner.mjs<br/>队列 + 预算 + STOP"]
  RD --> Q
  Q --> PJ["out/pages/P00X.json"]
  Q --> EV["out/events.jsonl"]
  Q --> QJ["out/queue.json"]
  PJ --> EX["export/render.mjs"]
  QJ --> EX
  EX --> MD["out/docs/*.md<br/>Markdown + Mermaid"]
```

逐页顺序（`runCrawl` 内部）：

1. 从队列取出 `queued` / `failed` 项，校验 origin 白名单与风险等级。
2. `Page.navigate` 并等待 `document.readyState === complete`，再等待 `stableMs` 观察窗口。
3. `Runtime.evaluate(PROBE_SOURCE)` 取回页面结构（纯数据）。
4. `summarizePage` 生成计数与风险等级；`NetworkCollector.take()` 取走本次导航期间的请求记录。
5. 写入 `out/pages/<id>.json` 与 `out/events.jsonl`，更新队列状态。
6. 从摘要中的链接发现新页面，剥离 `#` 后按 origin 过滤入队（危险标签链接不入队）。

## 4. 队列状态机

队列持久化在 `out/queue.json`，支持中断后续跑（再次执行 `scan` 会继续消费未完成项）。

```mermaid
stateDiagram-v2
  [*] --> queued: 入队（入口页 / 发现的新链接）
  queued --> exploring: 取出并开始导航
  exploring --> explored: 结构采集成功且观察风险 A/B
  exploring --> needs_review: 观察风险为 C（仅记录，不继续）
  exploring --> restricted: origin 不在白名单 / 预判风险 C
  exploring --> failed: 导航或求值异常
  failed --> queued: 下一轮重新取出（attempts 递增）
  explored --> [*]
  needs_review --> [*]
  restricted --> [*]
```

| 状态 | 含义 | 是否会被下一轮取出 |
|---|---|---|
| `queued` | 已入队，尚未访问 | 是 |
| `exploring` | 正在导航/求值（中间态） | 否（若进程中断会停留在该状态，需人工置回 `queued`） |
| `explored` | 已采集结构并落盘 | 否 |
| `needs_review` | 页面观察结果达到风险 C，等待人工判断 | 否 |
| `restricted` | 被白名单或预判风险拦截，未导航 | 否 |
| `failed` | 导航/求值异常，记录了 `reason` | 是（受 `retries` 与预算约束） |

补充：`risk === 'C'` 的待访问项在取出时直接置为 `restricted`，不会导航；而页面**实际观察**到风险 C 时置为 `needs_review`，但仍会写入该页 JSON 供人工复核。

## 5. 扩展点：替换浏览器后端

`browser` 层对上层暴露的是一个很窄的契约。要接入其他后端（如自研的调试通道或另一浏览器），只需提供同形实现，无需改动 `inspector` / `export`。

需要实现的成员：

| 成员 | 签名约定 | 用途 |
|---|---|---|
| `listTargets(host, port)` | `async → Target[]` | 返回可调试目标，至少含 `type`、`url`、`webSocketDebuggerUrl` |
| `pickTarget(targets, opts)` | `→ Target` | 选择一个 `type === 'page'` 的目标 |
| `CdpClient.connect(target, timeoutMs)` | `async → client` | 建立会话 |
| `client.enableDomains({ network, dom })` | `async` | `Page.enable` / `Runtime.enable` / 可选 `DOM.enable` / `Network.enable` |
| `client.navigate(url, { timeoutMs, stableMs })` | `async` | 导航并等待稳定 |
| `client.evaluate(expression)` | `async → value` | 求值并返回值 |
| `client.on(event, fn)` | `→ unsubscribe` | 订阅事件（网络元数据依赖 `Network.requestWillBeSent` 等） |
| `client.screenshot()` | `async → base64` | 可选能力 |
| `client.close()` | `→ void` | 释放资源 |

接入步骤：

1. 新增后端实现文件（例如 `src/browser/your-backend.mjs`），导出上述同名函数/类。
2. 在 `src/cli.mjs` 与 `src/crawler/runner.mjs` 的导入处切换后端（当前为硬编码导入，属已知的可替换点）。
3. 保持 `Network.*` 事件名与字段形状不变，`network/collect.mjs` 即可复用；若后端无网络事件，请返回空记录而非编造数据。
4. 若后端不支持 `Runtime.evaluate`，则 `probe.mjs` 需要改为通过 DOM 序列化等方式取数——这属于结构性改动，需同时更新 `docs/Safety.md` 的边界描述。

约束：任何后端实现都必须保留"只读"语义——只允许导航与读取，不得暴露点击、填写、提交等能力给爬虫层。

## 6. 相关文档

- 安装与命令：`docs/Getting_Started.md`
- 安全边界与脱敏：`docs/Safety.md`
- Agent 集成与证据分级：`docs/Agent_Integration.md`
