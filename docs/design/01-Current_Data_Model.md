# 01 — 当前数据模型盘点（v0.1.1 真实代码）

> 本文只描述**当前代码中实际存在**的数据结构，不设计未来模型。
> 所有字段均来自对以下文件的逐行审查：`probe.mjs`、`summarize.mjs`、`collect.mjs`、`runner.mjs`、`menus.mjs`、`render.mjs`、`config.mjs`、`fsutil.mjs`、`redact.mjs`、`cli.mjs`，以及 `examples/sample-output/` 的真实运行产物。
> 标注约定：**[事实]** = 代码可直接验证；**[缺口]** = 当前不存在；**[风险]** = 由事实推出的兼容/稳定性问题。

---

## 0. 数据流总览 [事实]

```
浏览器已登录页面
   │  CDP Runtime.evaluate(PROBE_SOURCE)      → raw probe（内存，不落盘）
   │  CDP Network.requestWillBeSent 等事件     → NetworkCollector.records（内存）
   ▼
summarizePage(raw)                            → summary（脱敏后的页面结构）
   ▼
runner: { itemId, ...summary, network, screenshot }
   ▼  writeJson
out/pages/P001.json
   ▼  buildArtifacts → render.mjs
out/docs/{P001.md, System_Tree.md, API_Inventory.md, Coverage_Report.md, Evidence_Log.md}
out/summary.json
out/queue.json  ── Queue（扫描前/中持续写）
out/events.jsonl── appendJsonl（每页 explored 事件）
out/screenshots/P001.png ── writeScreenshot（可选）
```

关键结论：**当前只有一个落盘实体 `pages/P001.json` 承载页面结构 + 网络 + 截图元数据；不存在独立的 Page / Function / API / Evidence 文件。**

---

## 1. 页面 JSON（`out/pages/P001.json`）[事实]

生成位置：`runner.mjs:131` `writeJson(path.join(pagesDir, `${item.id}.json`), { itemId, ...summary, network, screenshot })`。
消费位置：`cli.mjs:48-50`（buildArtifacts 读取全部 pages）、`render.mjs` 全部渲染函数。

### 1.1 顶层字段真实清单

| 字段 | 类型 | 来源 | 生成位置 | 说明 |
|---|---|---|---|---|
| `itemId` | string | Queue item.id | `runner.mjs:131` | `P001`/`P002`…，扫描序号，非内容派生 |
| `url` | string | probe.url | `probe.mjs:80` → `summarize.mjs:67` | 经 `maskQuery` 脱敏 |
| `title` | string | probe.title | `probe.mjs:79` → `summarize.mjs:68` | 经 `redactText` |
| `route.path` | string | `location.hash || location.pathname` | `probe.mjs:81` → `summarize.mjs:69` | **保留完整 hash**，不剥离查询 |
| `route.search` | string | `location.search` | `probe.mjs:81` → `summarize.mjs:16-21,69` | 用假前缀 `http://web-recon.local/` 包裹后 `maskQuery` 再截取 |
| `headings` | string[] | `h1,h2,h3` | `probe.mjs:82` | 去重，≤30，文本脱敏 |
| `tabs` | string[] | `[role=tab]` 等 | `probe.mjs:59` | 去重，文本脱敏 |
| `tables` | object[] | `table` | `probe.mjs:10-20` | 见 1.2；**只有表头/计数，无数据行** |
| `fields` | object[] | `input,select,textarea` | `probe.mjs:31-52` | 见 1.3；**不读 value** |
| `buttons` | object[] | button/role/a.button/.el-button | `probe.mjs:22-29` | 见 1.4；`summarize` 追加 `risky` |
| `links` | object[] | `a[href]` | `probe.mjs:54-57` | 见 1.5；≤200，href 经 `maskQuery` |
| `dialogs` | object[] | `[role=dialog]` 等 | `probe.mjs:61-66` | 见 1.6 |
| `pagination` | boolean | 选择器命中 | `probe.mjs:68` | `.el-pagination/.pagination/[aria-label*=page]` |
| `menuItems` | object[] | aside/nav/.el-menu | `probe.mjs:70-76` | 见 1.7 |
| `textSample` | string | `document.body` | `probe.mjs:91` | 前 2000 字符，脱敏 |
| `counts` | object | summarize 计算 | `summarize.mjs:80-89` | 见 1.8 |
| `risk` | object | summarize 计算 | `summarize.mjs:90-93` | 见 1.9 |
| `network` | object[] | NetworkCollector | `collect.mjs:12-44` | 见第 2 节 |
| `screenshot` | object | capturePageScreenshot | `runner.mjs:57-74` | 见第 6 节 |

### 1.2 tables[i] [事实]

| 字段 | 类型 | 生成位置 | 说明 |
|---|---|---|---|
| `index` | number | `probe.mjs:14` | 页面内表格序号 |
| `headers` | string[] | `probe.mjs:11-12,15` | `thead tr` 首行去重；无 thead 时退回 `rows[0]` |
| `headerRows` | number | `probe.mjs:16` | thead 行数 |
| `rowCount` | number | `probe.mjs:17` | `t.rows.length - headerRows`，最小 0 |
| `columnCount` | number | `probe.mjs:18` | 首行单元格数 |

过滤条件：`headers.length > 0`（`probe.mjs:20`）。空表头表格被丢弃。

### 1.3 fields[i] [事实]

`tag`（小写标签名）、`type`（`getAttribute('type')`，非 input 常为空）、`label`（≤60，label[for]/包裹 label/`.el-form-item__label`）、`placeholder`（≤60）、`name`（`getAttribute('name')`）、`required`（bool）。过滤 `type === 'hidden'`（`probe.mjs:52`）。

### 1.4 buttons[i] [事实]

`text`（≤60）、`cls`（className 前 80）、`disabled`（bool，含 `is-disabled` 类）、`inTableRow`（bool，`closest('tbody tr')`）；`summarize.mjs:35` 追加 `risky: isDangerousLabel(text)`。

### 1.5 links[i] [事实]

`text`（≤60，脱敏）、`href`（原 `getAttribute('href')`，经 `maskQuery`）。已被 runner 用于入队（`runner.mjs:137-145`）。

### 1.6 dialogs[i] [事实]

`title`（≤60，来自 `.el-dialog__title/.modal-title/h1-h3`）、`visible`（bool）、`fieldCount`（内部 input/select/textarea 数）。

### 1.7 menuItems[i] [事实]

`text`（≤60）、`href`（`getAttribute('href') || ''`）、`depth`（0/1：`closest('.el-submenu,.el-sub-menu,ul ul')`）。已被 runner 用于入队（`runner.mjs:148-156`）。

### 1.8 counts [事实]

`tables / columns / fields / buttons / riskyButtons / links / dialogs / tabs`，均为 number；`columns` 是**跨表去重后的表头总数**，不是列数之和（`summarize.mjs:25-26,82`）。

### 1.9 risk [事实]

`class`: `'A' | 'B' | 'C'`，规则 `summarize.mjs:61-63`：未禁用且 `risky` 的按钮数 `0→A`，`1-3→B`，`>3→C`。
`reasons`: string[]，最多 8 条，形如 `risky control: 删除`（`summarize.mjs:92`）。

### 1.10 真实 JSON 示例 [事实，节选自 examples/sample-output 对应结构]

> 仓库内 `sample-output/` 未收录 `pages/*.json`（见其 README 第 30 行），以下按 `runner.mjs:131` 的字段拼装、字段值取自同一批真实产物 `P001.md` / `API_Inventory.md`，并省略长数组。

```json
{
  "itemId": "P001",
  "url": "http://127.0.0.1:8080/#/dashboard",
  "title": "Acme Inventory Demo",
  "route": { "path": "#/dashboard", "search": "" },
  "headings": ["仪表盘", "最近订单", "商品列表", "系统设置"],
  "tabs": [],
  "tables": [
    { "index": 0, "headers": ["订单号", "客户", "状态", "金额", "创建时间"], "headerRows": 1, "rowCount": 3, "columnCount": 5 }
  ],
  "fields": [
    { "tag": "input", "type": "search", "label": "搜索", "placeholder": "按姓名或邮箱搜索", "name": "", "required": false }
  ],
  "buttons": [
    { "text": "登录", "cls": "el-button", "disabled": false, "inTableRow": false, "risky": false }
  ],
  "links": [
    { "text": "用户管理 Users", "href": "#/users" }
  ],
  "dialogs": [
    { "title": "登录 Demo", "visible": false, "fieldCount": 2 }
  ],
  "pagination": false,
  "menuItems": [
    { "text": "仪表盘 Dashboard", "href": "#/dashboard", "depth": 0 }
  ],
  "textSample": "…",
  "counts": { "tables": 5, "columns": 17, "fields": 13, "buttons": 1, "riskyButtons": 0, "links": 7, "dialogs": 3, "tabs": 0 },
  "risk": { "class": "A", "reasons": [] },
  "network": [
    { "id": "…", "method": "GET", "url": "http://127.0.0.1:8080/", "type": "Document", "at": 1764200000000, "requestHeaders": {}, "status": 200, "mimeType": "text/html", "responseHeaders": {}, "durationMs": 2 }
  ],
  "screenshot": { "enabled": false, "status": "disabled" }
}
```

---

## 2. Network 记录（`pages/P001.json.network[]`）[事实]

生成位置：`collect.mjs:12-44`；被 `render.mjs:94-102`（API 索引）、`cli.mjs:68-76`（端点计数）消费。

| 字段 | 类型 | 写入时机 | 说明 |
|---|---|---|---|
| `id` | string | requestWillBeSent | CDP `requestId`，仅本次会话有效 |
| `method` | string | requestWillBeSent | HTTP 方法 |
| `url` | string | requestWillBeSent | `maskQuery` 后完整 URL（含 host、hash） |
| `type` | string | requestWillBeSent | CDP `type`（Document/XHR/Fetch/…） |
| `at` | number | requestWillBeSent | `Date.now()` **毫秒整数**（与别处 ISO 字符串不一致） |
| `requestHeaders` | object | requestWillBeSent | `redactHeaders` 后 |
| `postDataShape` | object\|undefined | requestWillBeSent | 仅 `saveBodies=true` 时；`shapeOf` 结果，≤2 层 |
| `status` | number | responseReceived / loadingFailed | 失败为 `0` |
| `mimeType` | string | responseReceived | — |
| `responseHeaders` | object | responseReceived | `redactHeaders` 后 |
| `durationMs` | number | 响应或失败 | `Date.now() - at` |
| `failed` | string\|undefined | loadingFailed | CDP `errorText` |

**响应正文从不写入**（`collect.mjs` 未订阅 `Network.getResponseBody`）。

### 2.1 API 索引（`apiIndex()` 内存结构）[事实]

生成位置：`collect.mjs:78-98`，只在 `renderApiMarkdown` 中调用，不落盘独立文件。

```json
{ "method": "GET", "path": "/", "calls": 1, "statuses": [200], "types": ["Document"] }
```

聚合键 = `` `${r.method} ${new URL(r.url).pathname}` ``（`collect.mjs:86`）。
特点/问题：
- **不含 host**：跨 host 同名 path 会合并。
- **不含 page 归属**：无法回答"哪个页面调用了它"。
- 浏览器扩展请求（`chrome-extension://`）会被纳入（v0.1.1 端到端验收已观察到）。
- URL 解析失败时 `path` 退化为原始脱敏 URL。

---

## 3. 队列（`out/queue.json`）[事实]

生成/消费：`runner.mjs:12-55`（Queue 类）、`cli.mjs:35-40`、`renderCoverage`（`render.mjs:104-119`）。

### 3.1 顶层

`{ items: object[], startedAt: string|null, updatedAt: string|null }`
时间均为 `new Date().toISOString()`（UTC ISO 8601）。

### 3.2 items[i]

| 字段 | 类型 | 生成位置 | 说明 |
|---|---|---|---|
| `id` | string | `runner.mjs:24` | `P` + 三位序号 = `items.length + 1` |
| `url` | string | `add()` 入参 | **原始完整 URL**（未脱敏落盘，来自已登录页面/起始 URL） |
| `name` | string | `add()` 入参 | 入口为 `entry`，其余为链接/菜单文本（经 summarize 脱敏） |
| `risk` | string | `add()` 入参 | 入队时风险，默认 `'A'` |
| `status` | string | `setStatus()` | 见 3.3 |
| `attempts` | number | `setStatus()` | 每次 exploring +1 |
| `discoveredAt` | string ISO | `add()` | — |
| `updatedAt` | string ISO | `setStatus()/save()` | — |
| `reason` | string | 异常/受限时 patch | 错误或 skip 原因 |
| `observedRisk` | string | `runner.mjs:125,128` | 导航后实测 risk.class |
| `discoveredChildren` | array | `runner.mjs:125` | **始终写入 `[]`，无实际内容** |

### 3.3 status 枚举 [事实]

`queued`（初始）→ `exploring`（导航中）→ `explored` / `needs_review`（risk C）；
旁路：`restricted`（`--allow-origin` 不符，或入队时 risk C）、`failed`（异常）。
失败页**不自动重试**（v0.1.1 已移除 retries），需人工把 `status` 改回 `queued`。

### 3.4 去重 [事实]

`Queue.add()` 用 `this.state.items.some(i => i.url === url)`（`runner.mjs:22`）——**完整 URL 字符串精确相等**。
hash 路由保留完整片段，因此 `#/orders/detail?id=1` 与 `?id=2` 是两条不同队列项（真实产物 P005/P007/P008 印证）。

---

## 4. 菜单树（`System_Tree.md` 内存结构）[事实]

生成：`menus.mjs:2-31`（`buildMenuTree`），消费：`render.mjs:66-70`。

节点：`{ name, href, depth, isRoute, children: [] }`
- `isRoute = routePattern.test(href)`，默认 `/#/`（`menus.mjs:9`）。
- 去重键 `` `${name}|${href}` ``（`menus.mjs:15`）。
- 层级由 `depth` 栈推导；probe 只产出 0/1 两档（`probe.mjs:75`）。
- `flattenTree` 输出 `{name,href,depth,isRoute}`（`menus.mjs:33-39`）。
- `toMermaid` 生成 `graph LR`（`menus.mjs:41-56`）。

**注意**：menu tree 来源于所有页面的 `menuItems` 合并，是"观察到过的菜单项集合"，不是某站点导航配置的权威导出。

---

## 5. Markdown 导出结构（`out/docs/`）[事实]

全部由 `cli.mjs:45-66` 的 `buildArtifacts()` 写入，`scan` 结束自动调用，`build` 单独重渲染。

| 文件 | 渲染函数 | 内容结构 |
|---|---|---|
| `P00X.md` | `renderPageMarkdown` `render.mjs:7-62` | 元信息表 → Headings → Tables → Form fields → Buttons → Links → Dialogs → Network metadata → Open questions（固定两句 UNKNOWN） |
| `System_Tree.md` | `renderSystemTree` `render.mjs:64-92` | Menu tree(Mermaid) → Flat menu → Pages 表 → Page relationships (inferred) |
| `API_Inventory.md` | `renderApiMarkdown` `render.mjs:94-102` | 端点数 + Method/Path/Calls/Status/Types 表 |
| `Coverage_Report.md` | `renderCoverage` `render.mjs:104-119` | 6 项统计（队列数/已探索/有表/有字段/待复核/受限） |
| `Evidence_Log.md` | `renderEvidenceLog` `render.mjs:121-128` | 每页一行 `EV-P00X \| Page structure captured \| E1 \| url` |

### 5.1 两处关键"伪结构" [事实]

1. **`Evidence_Log.md` 不是证据实体**：行由页面循环生成（`render.mjs:123-125`），claim 恒为 `Page structure captured`，level 恒为 `E1`，ID 由 `itemId` 拼出。**没有独立证据记录、没有时间戳、没有关联函数/接口、没有人工确认字段。**
2. **"Page relationships (inferred)"**：当两页共享 ≥3 个表头时画虚线 `shared N columns`（`render.mjs:80-88`），并自带免责声明（`:90`）。当前示例 8 页全互联（"shared 18 columns"），说明该启发式在 demo 站上信息量极低。

---

## 6. 截图与文件存储 [事实]

| 文件 | 生成 | 内容 |
|---|---|---|
| `out/screenshots/P00X.png` | `runner.mjs:57-74` → `fsutil.mjs:26-47` | 原始 PNG，**无任何自动脱敏** |
| `out/events.jsonl` | `runner.mjs:132` | `{ at(ISO), id, event:'explored', counts }`，追加写 |

`screenshot` 元数据真实取值：

```json
{ "enabled": false, "status": "disabled" }
{ "enabled": true, "status": "saved", "path": "screenshots/P001.png", "bytes": 123456 }
{ "enabled": true, "status": "skipped", "path": "screenshots/P001.png", "bytes": 3000000, "reason": "screenshot exceeds 2097152 bytes" }
{ "enabled": true, "status": "failed", "path": "screenshots/P001.png", "reason": "CDP timeout: Page.captureScreenshot" }
```

`writeScreenshot` 先按 base64 估算、再按 PNG 魔数校验、再按真实字节判断上限（`fsutil.mjs:30-46`）。

---

## 7. 标识与时间 [事实]

| 项 | 现状 | 生成位置 |
|---|---|---|
| 页面 ID | `P001` = 队列插入顺序，非 URL/内容派生 | `runner.mjs:24` |
| API ID | **不存在**；只有 CDP `requestId`（会话内有效） | `collect.mjs:15` |
| Function ID | **不存在** | — |
| Evidence ID | **不存在**；`EV-P00X` 仅在 Markdown 渲染时拼出 | `render.mjs:124` |
| 扫描 ID | **不存在** | — |
| Schema 版本 | **不存在**；`summary.json` 只有 `generatedAt/pages/endpoints` | `cli.mjs:60-64` |
| 时间格式 | 混用：`network.at` 毫秒整数；其余 ISO 字符串 | `collect.mjs:19` vs `runner.mjs:30` |

---

## 8. 当前存在的问题与兼容性风险 [核心结论]

### 8.1 缺口 [缺口]

1. **四种核心实体只有一种半**：有页面记录，无 Function、无独立 API 记录、无独立 Evidence 记录。
2. **无稳定标识**：`P001` 依赖队列插入顺序；换起始页、增删队列项、分多次扫描都会导致同一 URL 的 ID 变化。
3. **无关联关系**：页面↔接口、页面↔功能、功能↔接口均无字段；`apiIndex` 刻意按 method+path 聚合，丢失页面归属。
4. **无三层证据语义**：E1–E4 只作为 Skill 的分析约定和 `Evidence_Log.md` 的硬编码字符串存在，没有数据结构承载；Confidence、Verification Status 完全不存在。
5. **无冲突处理**：任何结论都无覆盖/并存机制；重新扫描直接覆盖 `pages/P00X.json`（`writeJson` 非追加）。
6. **无扫描元数据**：不知道哪次扫描用了什么命令、配置、起止时间、授权范围；`summary.json` 太薄。
7. **无失败页产物**：`failed` 页不写 `pages/*.json`，只有 `queue.json.reason`，证据链断裂。
8. **`discoveredChildren` 恒空**：预留字段无实现，易被误读为"无子页面"。

### 8.2 稳定性风险 [风险]

| 风险 | 事实依据 | 后果 |
|---|---|---|
| ID 漂移 | `runner.mjs:24` 用 `items.length+1` | 二次扫描/续跑产生同名不同页，`docs/P00X.md` 被静默覆盖 |
| 时间格式混用 | epoch ms vs ISO | 下游需两套解析；排序/关联易错 |
| `at` 是客户端时钟 | `Date.now()` 在 Node 侧 | 与服务端时间、跨扫描对齐不可靠 |
| URL 精确去重 | `runner.mjs:22` | `?a=1` 与 `?a=2`、尾斜杠差异产生重复页 |
| API 噪声 | `apiIndex` 不过滤扩展请求 | 接口目录失真 |
| 跨 host 合并 | `apiIndex` 只用 pathname | 第三方 API 与本站 API 无法区分 |
| `columns` 语义 | 跨表去重表头数 | 与直觉"列数总和"不符，易误读 |
| 表头驱动的关系推断 | ≥3 共享表头 | demo 站 8 页全互联，噪声大 |

### 8.3 兼容性硬约束（任何 v0.2 改动必须遵守）[风险]

1. `cli.mjs:48-50` 通过 `pages/*.json` 的 `itemId` 命名 `docs/P00X.md`；改 ID 规则必须同步改渲染路径。
2. `render.mjs` 全部函数直接读取扁平字段（`counts`、`risk.class`、`network`、`menuItems`）；新增结构若删除这些字段会破坏导出。
3. `skills/web-recon/SKILL.md` 第 102-125 行教 Agent 按现有字段名阅读；字段改名会让 Skill 失效。
4. `examples/sample-output/` 是真实抓取产物，是格式契约的活样本；新模型需提供兼容视图或迁移说明。
5. `queue.json` 可被人工编辑以重试失败页（`Safety.md` 第 59 行）；状态枚举与文件位置不可随意变更。

---

## 9. 盘点结论

当前实现是一个**面向单页结构清单的扁平模型**：一次扫描写出一批互不关联的 `P00X.json` 和五份 Markdown。它忠实记录"看到了什么"，但没有记录"谁发现的、和谁有关、有没有被确认"。

v0.2 的核心工作不是重写采集，而是：
- 给现有扁平记录补上**稳定标识**和**实体间引用**；
- 把散落在 Skill/Skill 文档约定中的 E1–E4、Confidence、Verification 变成**真实字段**；
- 把"菜单树/关系提示"升级为**可追溯的 Page / Function / Documentation 三棵树**；
- 全程保持第 8.3 节的五项兼容约束。
