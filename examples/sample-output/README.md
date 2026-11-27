# Sample Output

本目录是 WebRecon 对一个**虚构 demo 站**执行真实抓取后留下的运行产物，用于展示输出格式，
**不是**手写的示例文档，也不是某个真实系统的资料。

- 抓取目标：`http://127.0.0.1:8080`（`examples/demo-app/` 里的单页应用）
- 起始路由：`/#/dashboard`；页面：`#/dashboard`、`#/users`、`#/items`、`#/orders`、
  `#/orders/detail?id=1`、`#/settings`
- 站点中的用户、商品、订单数据全部为假数据

## 生成命令

```bash
node examples/demo-app/serve.mjs      # 提供 http://127.0.0.1:8080
node src/cli.mjs scan --allow-origin http://127.0.0.1:8080 --url "/#/dashboard" --max-pages 10 --out ./out
node src/cli.mjs build --out ./out    # 由已抓取的 pages/ 重新渲染 docs/
```

## 目录说明

| 文件 | 内容 |
|---|---|
| `System_Tree.md` | 菜单树（Mermaid）、页面表、页面关联提示 |
| `Coverage_Report.md` | 队列规模、已探索/待复查的统计 |
| `Evidence_Log.md` | E1 级证据（浏览器事实）及其来源 URL |
| `P001.md` / `P002.md` | 单页结构清单：标题、表格列、表单字段、按钮、对话框 |
| `API_Inventory.md` | 端点索引；本示例**仅保留前 20 行数据行**，完整列表在运行时生成 |
| `queue.sample.json` | 队列快照；已移除 `queued` 项，仅保留 `explored` / `needs_review` |

未收录 `pages/*.json` 与 `events.jsonl`，以控制仓库体积；它们由 `scan` 在本地生成。

## 阅读时请注意

- **结构 ≠ 业务逻辑。**“已探索”只代表页面结构与字段被抓取，不代表流程、校验规则或
  数据来源被理解。每页的 Open questions 保留 `UNKNOWN` 才是正确状态。
- **风险分级由危险控件文本启发式得出。** A/B/C 来自按钮与字段文本（如“删除”“编辑”
  “审批”“导入”）的匹配结果，是“可能产生写入”的提示，不是漏洞结论，也不代表已实际执行。
- 相似列名只作为页面共享数据源的**线索**，不是证据。
- 端点为元数据记录：不保存响应体，查询参数已脱敏。

## 脱敏

示例中的主机地址只有 `127.0.0.1`，无真实公司名、人名、内网地址或业务单号。
`users` / `items` / `orders` 等通用词属于 demo 站本身的菜单命名，予以保留。
