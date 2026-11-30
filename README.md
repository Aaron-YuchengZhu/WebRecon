# WebRecon

WebRecon 是一个 **AI Agent 辅助的 Web 系统勘察工具**：连接你已经登录的浏览器，只读采集页面结构、路由、菜单、Network 元数据和截图，输出结构化清单，供 AI Agent 继续做页面与业务流程分析。

它不登录、不点击、不提交表单，不替你理解业务。它只负责**取证**。

## 1. 它是什么

```text
已登录浏览器 --CDP--> WebRecon Core --写入--> pages/*.json + docs/*.md + screenshots/*.png
                                      |
                                      +--> 唯一 Skill 指导 Agent 读产物、做分析
```

- **Core**：`src/` 下的 CLI 与采集逻辑。
- **Skill**：`skills/web-recon/SKILL.md`，唯一一个，指导 Agent 使用工具和做证据分级。
- **MCP / 多 Agent / Harness**：未实现，也不在本项目范围内。

## 2. 如何启动

需要 Node.js ≥ 18 和 Chrome / Edge。用**独立浏览器配置**启动，避免调试端口被日常实例吞掉：

```bash
# Chrome / Edge（示例）
chrome --remote-debugging-port=9222 --user-data-dir=/tmp/web-recon-profile http://127.0.0.1:8080
```

Windows Edge 如果连不上，加 `--remote-allow-origins=*`：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" `
  --remote-debugging-port=9222 --remote-allow-origins=* `
  --user-data-dir="C:\temp\web-recon-profile" http://127.0.0.1:8080
```

在浏览器里**手动登录**目标系统。WebRecon 不处理账号密码。

确认调试端口可用：

```bash
node src/cli.mjs doctor --port 9222
```

输出 `browser reachable at 127.0.0.1:9222, targets=N` 即可。

## 3. 如何使用

一条命令完成采集和报告生成：

```bash
node src/cli.mjs scan \
  --allow-origin http://127.0.0.1:8080 \
  --url "/#/dashboard" \
  --max-pages 10 \
  --screenshot \
  --out ./out
```

参数说明：

| 参数 | 作用 |
|---|---|
| `--allow-origin` | **必填**。只允许导航到这个 origin。 |
| `--url` | 起始路由，相对 `--allow-origin` 解析。支持 `/#/x` 和 `--url=/#/x`。 |
| `--max-pages` | 单次运行最多采集多少页，默认 20。 |
| `--max-runtime-ms` | 单次运行总时长预算，默认 600000。 |
| `--request-timeout-ms` | 单页导航超时，默认 30000。 |
| `--stable-ms` | 导航后等待渲染稳定的时间，默认 800。 |
| `--out` | 输出目录，默认 `./out`。 |
| `--screenshot` | 每页保存一张 PNG。 |
| `--screenshot-max-bytes` | 截图字节上限，默认 2097152；超限只记元数据。 |
| `--save-bodies` | 只记录请求体**形状**（键名/类型），不记录值。 |

> Git Bash / MSYS 下以 `/` 开头的参数会被自动转换成 Windows 路径。这里请写完整 URL（`--url "http://127.0.0.1:8080/#/dashboard"`），或在 PowerShell 中使用 `/#/dashboard`。

`scan` 结束会自动生成 Markdown 报告。只有手工改过 `out/pages/*.json` 后，才需要单独重渲染：

```bash
node src/cli.mjs build --out ./out
```

紧急停止：在 `out/` 下创建 `STOP` 文件，当前页结束后停止。失败页面记为 `failed`，**不会自动重试**；需要人工把 `queue.json` 里对应项的 `status` 改回 `queued`。

## 4. 生成什么结果

```text
out/
├── queue.json                 队列、状态、风险等级
├── events.jsonl               逐页事件日志
├── summary.json               页面数与端点数
├── STOP                       可选，存在即停止
├── pages/P001.json            单页：结构 + 网络元数据 + 截图状态
├── screenshots/P001.png       可选，--screenshot 开启时生成
└── docs/
    ├── P001.md                单页结构清单
    ├── System_Tree.md         菜单树 + 页面表 + 关系提示
    ├── API_Inventory.md       端点索引（仅元数据）
    ├── Coverage_Report.md     采集覆盖情况
    └── Evidence_Log.md        E1 级证据与来源
```

注意：

- 发现链接会保留完整 hash；同一路径不同 hash 路由按不同页面处理。建议一次扫描聚焦一个入口路由。
- 没有 `href` 的 SPA 菜单按钮不会被自动点击；需要人工在浏览器里展开后再扫对应路由。
- 截图**没有自动脱敏**，可能包含凭证或个人信息，按敏感产物处理。
- 请求头、敏感查询参数、文本中的凭证模式已脱敏；响应体始终不保存。细节见 [docs/Safety.md](docs/Safety.md)。

## 5. 如何交给 AI Agent 分析

把 `out/` 目录和唯一 Skill 交给 Agent：

1. 加载 `skills/web-recon/SKILL.md`。
2. 告诉 Agent 读取 `out/docs/System_Tree.md`、`out/docs/API_Inventory.md` 和需要细看的 `out/pages/P00X.json`。
3. 让 Agent 按 E1（浏览器事实）/ E2（后端事实）/ E3（推测）/ E4（未知）输出页面功能树、业务流程和分析报告。

Skill 只负责**怎么读产物、怎么分析、怎么标注证据**，不重复实现 Core 的采集能力。

## 6. 试用和自检

```bash
npm run demo                      # 启动虚构 demo 站 http://127.0.0.1:8080
npm test                          # 单元测试
npm run smoke                     # 不依赖浏览器的逻辑冒烟
```

真实端到端演示需要另开一个带调试端口的浏览器，然后按第 3 节执行 `scan`。`examples/sample-output/` 是一次真实 demo 扫描留下的产物示例，数据全部虚构。

## 7. 许可

LICENSE 为 MIT。本地个人使用不受影响；如果要公开发布，MIT 表示允许他人自由使用、修改和再分发，需保留版权声明。若只想自己用、不公开，可以保留原样，也可以改成私有声明。

## 8. 命令速查

```bash
node src/cli.mjs doctor --port 9222
node src/cli.mjs scan --allow-origin <origin> --url "/#/start" --out ./out --screenshot
node src/cli.mjs build --out ./out
node src/cli.mjs help
```

## 9. 开发交接

后续开发（v0.1.1 → v0.4）的现状、实施顺序、验收基线与硬约束见 [HANDOFF.md](HANDOFF.md)。v0.2 的架构决策以 [docs/design/08-Decision_Freeze.md](docs/design/08-Decision_Freeze.md) 为准。
