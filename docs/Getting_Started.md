# 快速开始

从零开始运行 `web-recon`：准备环境 → 启动带调试端口的浏览器 → 连通性自检 → 扫描 → 生成文档。

## 1. 前置条件

- Node.js **18 或更高版本**（需要原生 `fetch`、`WebSocket` 与 `node:test`）。
  ```bash
  node -v
  ```
- Chrome 或 Edge 桌面版（本工具通过 CDP 与之通信，不依赖 Selenium/Playwright）。
- 一个**你已获得授权**、且最好位于测试环境的 Web 应用。本文示例统一使用 `http://127.0.0.1:8080`。

获取依赖（本项目零第三方依赖，`npm install` 只用于生成锁文件/脚本入口）：

```bash
npm install
npm test
```

## 2. 启动带调试端口的浏览器

关键点：必须使用**独立的 `--user-data-dir`**。若复用日常浏览器配置，调试端口常被已有实例占用而静默失效；独立目录也能避免把真实登录态与浏览历史混入探索会话。

```bash
# Windows (Chrome)
"C:\Program Files\Google\Chrome\Application\chrome.exe" ^
  --remote-debugging-port=9222 ^
  --user-data-dir="C:\temp\web-recon-profile" ^
  http://127.0.0.1:8080

# Windows (Edge)
"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" ^
  --remote-debugging-port=9222 ^
  --user-data-dir="C:\temp\web-recon-edge-profile" ^
  http://127.0.0.1:8080
```

```bash
# macOS
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9222 \
  --user-data-dir="/tmp/web-recon-profile" \
  http://127.0.0.1:8080

# Linux
google-chrome \
  --remote-debugging-port=9222 \
  --user-data-dir="/tmp/web-recon-profile" \
  http://127.0.0.1:8080
```

验证调试端口已就绪（应返回 JSON，包含 `webSocketDebuggerUrl`）：

```bash
curl http://127.0.0.1:9222/json/version
```

> 调试端口默认只监听本机回环地址。**不要**把 `--remote-debugging-address` 暴露到公网或内网。

## 3. 连通性自检：doctor

```bash
npm run doctor
# 等价于：node src/cli.mjs doctor --port 9222
```

预期输出：`browser reachable at 127.0.0.1:9222, targets=N`，并列出前几个目标的 `type` 与 `url`。

常用变体：

```bash
node src/cli.mjs doctor --port 9222 --host 127.0.0.1
```

## 4. 扫描：scan

```bash
node src/cli.mjs scan \
  --allow-origin http://127.0.0.1:8080 \
  --url "/#/dashboard" \
  --maxPages 5 \
  --out ./out
```

`--allow-origin` 为**必填**：任何不在该 origin 下的导航都会被拦截（状态记为 `restricted`）。`--url` 可以是相对路径，也可以是完整的同源地址；起始页在队列为空时自动入队（名称 `entry`，风险 `A`）。

### scan 完整参数表

| 选项 | 当前实现接受的键名 | 默认值 | 说明 |
|---|---|---|---|
| `--allow-origin` | 同名 | 无（必填） | 允许导航的 origin，例如 `http://127.0.0.1:8080`。按 **origin**（协议+主机+端口）比对，忽略路径 |
| `--url` | 同名 | `/` | 起始路由，相对 `--allow-origin` 解析；也接受完整同源 URL |
| `--port` | 同名 | `9222` | 浏览器调试端口 |
| `--host` | 同名 | `127.0.0.1` | 调试端口所在主机（仅本机回环场景） |
| `--max-pages` | `--maxPages` | `20` | 单次运行的页面上限（同时也是循环上限） |
| `--max-runtime-ms` | `--maxRuntimeMs` | `600000` | 单次运行总时长预算（毫秒），超时后停止取下一页 |
| `--request-timeout-ms` | `--requestTimeoutMs` | `30000` | 单页导航/求值超时（毫秒） |
| `--stable-ms` | `--stableMs` | `800` | 导航完成后的稳定观察窗口（毫秒），用于让异步渲染与请求完成 |
| `--retries` | 同名 | `1` | 失败页的重试预算（失败项状态为 `failed`，下一轮会被再次取出） |
| `--out` | 同名 | `./out` | 产物根目录，自动创建 |
| `--read-only` | `--readOnly` | `true` | 只读模式开关；**保留为 `true`**。设为 `false` 也不会让爬虫点击任何控件 |
| `--screenshot` | 同名 | `false` | 截图开关（预留给后续版本；当前版本解析该开关但不落盘截图） |

> 选项解析在 `src/core/config.mjs`：连字符写法（`--max-pages`）与驼峰写法（`--maxPages`）**等价**，两者都会映射到同一配置键。以 `node src/cli.mjs help` 为准。

### 运行期间的结构

```bash
# 紧急停止：在输出目录放置 STOP 文件，当前页结束后即停止
# Windows (PowerShell)
New-Item -ItemType File -Path .\out\STOP
# macOS / Linux
touch out/STOP
```

移除 `STOP` 后可再次执行 `scan` 继续消费队列。队列与已采集页面均持久化，支持续跑。

## 5. 重新渲染：build

```bash
node src/cli.mjs build --out ./out
```

`scan` 结束时会自动调用一次 `build`；当你手工整理/删除了 `out/pages/` 下的 JSON 或只想重出文档时，可单独执行。

## 6. 输出目录结构

```
out/
├─ queue.json           # 队列与每项状态、风险、尝试次数
├─ events.jsonl         # 逐页事件（id、时间、计数），追加写
├─ summary.json         # 生成时间、页面数、端点数
├─ STOP                # 可选，存在即触发停止
├─ pages/
│  ├─ P001.json         # 单页摘要（结构 + 网络元数据）
│  └─ P00N.json
└─ docs/
   ├─ P001.md           # 单页结构文档
   ├─ P00N.md
   ├─ System_Tree.md    # 菜单树 + 页面关系（Mermaid）
   ├─ API_Inventory.md  # 端点索引（仅元数据）
   ├─ Coverage_Report.md
   └─ Evidence_Log.md   # 证据日志（E1 起）
```

`out/` 属于**探索产物**，可能包含被测系统的菜单名与路径。请勿把真实站点的 `out/` 提交到公开仓库（见 `CONTRIBUTING.md` 的脱敏自查清单）。

页面 JSON 中的网络记录已做脱敏：敏感请求头置为 `***`、敏感查询参数值置为 `***`、超长值截断，且默认不保存任何响应体/请求体内容。

## 7. 常见问题

**连不上浏览器（`CDP connect failed` / `cannot list targets`）**

1. 确认浏览器由 `--remote-debugging-port=9222` 启动，且未被已在运行的实例接管（必须配独立 `--user-data-dir`）。
2. `curl http://127.0.0.1:9222/json/version` 是否返回 JSON。
3. 若浏览器只打开了空白页或仅 `devtools://` 目标，`pickTarget` 会报 `no debuggable page target found`——先手动打开一个普通页面（如 `http://127.0.0.1:8080`）。

**端口被占用**

- 换端口：启动浏览器时改用另一个空闲调试端口（只要不是 9222），随后在命令中加 `--port <该端口>`。
- 查占用（Windows）：`Get-NetTCPConnection -LocalPort 9222 | Select-Object OwningProcess`，再按需结束该进程（确认它不是你在用的浏览器）。

**SPA（单页应用）路由抓不全**

- 本版本在发现新链接时**会剥离 `#` 片段**用于去重，因此同一路径下不同 hash 路由会被折叠成同一项。建议一次扫描聚焦一个入口路由，例如 `--url "/#/dashboard"`。
- 若页面渲染偏慢，适当增大 `--stableMs`（如 1500）；若接口较慢，增大 `--requestTimeoutMs`。
- 菜单项来自已渲染的 DOM。未展开的折叠菜单不会被自动点击（点击属于交互，按只读策略禁止），需要在浏览器中手动展开后再扫描该页。

**扫描很慢 / 卡住**

- 检查 `out/STOP` 是否被误创建。
- 是否有页面命中 `--maxRuntimeMs` 预算（日志会出现 `runtime limit reached`）。
- 是否有大量 `restricted`：通常是跨 origin 的链接被过滤，属于预期行为。
