# 04 — 证据关联机制（Page → Function → API → Evidence）

> **冻结声明**：本文为设计基线；`08-Decision_Freeze.md` 已冻结最终决策。`confidence` 为枚举、`verification_status` 用新五值、L0–L4 以 08 为准。
> **本文是未来设计。** 当前代码没有 Function/API/Evidence 实体，也没有关联字段（`01` §8.1）。
> 本文回答五个问题：功能从哪发现？为什么认为接口与它有关？是观察还是推断？是否人工确认？哪些环节尚未验证？
> 头号原则：**按钮与 API 在同一页面出现，不构成因果关系。**

---

## 0. 关联总览

```text
Page ──(UI 入口, E1)──> Function ──(候选关联, E3)──> API
  │                       │                           │
  └──(DOM/Route/Menu/Network/Screenshot 证据)─────────┘
                          ↓
                   Evidence（每条结论可回溯）
                          ↓
         verification_status: auto_observed/auto_inferred/pending_review/human_confirmed/human_rejected
```

一条完整关联链由四段组成，每段单独标证据等级：

| 段 | 默认等级 | Core 能做到吗 |
|---|---|---|
| Page → Function（UI 入口存在） | E1 | 能（按钮/字段文本） |
| Function → API（因果） | E3 | **不能**，当前无交互、无时序证据 |
| Page → API（请求发生） | E1 | 能（Network 被动监听） |
| 任意结论 → `human_confirmed` | 需人工 | 不能 |

---

## 1. 场景：页面存在「导入」按钮

用任务给出的例子贯穿全文。

### 1.1 已观察到的（事实）

- Page：订单导入页，`page_id = pg_import`，来自 `menuItems[].text = "订单导入"`。
- Function：`fn_import_ui = "导入"`，来自 `buttons[].text = "导入"`，`inTableRow=false`，`disabled=false`。
- Evidence：`ev_dom_071`（DOM 文本）、`ev_menu_003`（菜单项）、`ev_shot_012`（截图）。
- API：同页捕获到 `POST /api/order/import`（E1：请求确实发生）。

### 1.2 未被证明的（未知）

- 点击「导入」是否就是发出该 POST？（同页出现 ≠ 因果）
- 是否上传了文件？文件格式要求是什么？
- 后端是否真的写入数据？成功/失败如何反馈？
- 是否有权限校验？

### 1.3 关联对象的真实记录方式 [设计]

```jsonc
{
  "function_id": "fn_import_ui",
  "function_name": "导入订单",
  "page_id": "pg_import",
  "ui_elements": [{ "kind": "button", "text": "导入", "disabled": false, "in_table_row": false }],
  "related_apis": [{
    "api_id": "api_order_import",
    "relation": "co_occurrence",
    "relation_evidence_level": "E3",
    "confidence": "low",
    "evidence_refs": ["ev_net_088"],
    "verification_status": "auto_inferred",
    "basis": "同页出现按钮‘导入’与 POST /api/order/import，路径命名相近",
    "verification_plan": "在测试环境点击一次并抓取 Network；或查前端事件绑定代码"
  }],
  "observation": {
    "ui_entry": { "observed": true, "evidence_level": "E1" },
    "interaction": { "observed": false, "evidence_level": "E4" },
    "api_link": { "observed": false, "evidence_level": "E3" },
    "business_result": { "observed": false, "evidence_level": "E4" }
  }
}
```

注意：`relation = "co_occurrence"` 明确表示"共现"，而不是 "triggers"。只有当有交互级证据时才允许写 `triggers` 并把等级升到 E2。

---

## 2. 关联证据等级（Link Evidence Level）

任务要求"设计关联证据等级和推断记录机制"。本文定义五级，对应 `02` 的 E1–E4 与置信度：

| 级别 | 名称 | 判定条件 | 可否写"触发" | verification_status |
|---|---|---|---|---|
| **L0** | Unknown | 无任何关联线索 | 否 | `Unknown` (E4) |
| **L1** | Co-occurrence | 按钮与 API 在同一页面出现 | 否 | `auto_inferred` (E3) |
| **L2** | Naming similarity | 按钮文本与 API 路径/方法语义相似（如"删除" ↔ `DELETE /user/{id}`） | 否 | `auto_inferred` (E3) |
| **L3** | Temporal adjacency | 有点击后短时间窗内的请求序列证据（需交互记录或日志） | 可写"候选触发" | `pending_review` (E3/E2) |
| **L4** | Verified causation | 人工核验或后端代码/日志确认 | 可写"触发" | `human_confirmed` (E2) |

**冻结**：自动推断最高 L2；L3/L4 需额外证据或人工确认，Core 不产生。

**当前 WebRecon 最高只能到 L2**（L3 需要交互记录，Core 不点击）。

### 2.1 每级允许的措辞（防止冒充）

| 级别 | 允许的报告措辞 | 禁止的措辞 |
|---|---|---|
| L0 | "未知，待确认" | 任何肯定句 |
| L1 | "同页出现，可能相关（E3）" | "该功能调用了此接口" |
| L2 | "命名相似，推测关联（E3）" | "点击后调用" |
| L3 | "时序上紧随点击，候选触发（E3）" | "已证明后端执行" |
| L4 | "已核验：点击触发该接口（E2，来源…）" | — |

---

## 3. 关联是如何被计算出来的（规则与反规则）

### 3.1 Core 可以自动生成的关联 [设计]

| 关联 | 规则 | 等级 |
|---|---|---|
| Page → Function（入口） | probe 的 `buttons/fields/dialogs` → Function 节点 | E1 |
| Page → API（请求发生） | `network[]` 记录归属该页 | E1 |
| Function → API（共现） | 同一 `page_id` 下同时存在 Function 与 API | E3 / L1 |
| Function → API（命名相似） | `DANGEROUS_LABELS` 或按钮文本 token 与 path 段匹配 | E3 / L2 |
| Page → Page（导航） | `links[].href` 指向已发现 `page_id` | E1 |

### 3.2 Core 禁止自动生成的关联 [设计]

1. **禁止**把"同页共现"写成 `triggers` / `calls`。
2. **禁止**把共享表头 ≥3 写成"同一数据源"（当前 `render.mjs:80-88` 已有免责声明，v0.2 保留并降级为 E3 提示）。
3. **禁止**把 `risk.class = C` 写成"已执行写操作"。它只是文本启发式（`02` §3.3）。
4. **禁止**根据 API 路径中的 `delete/update/import` 反推"用户已执行删除/更新/导入"。请求存在 ≠ 业务结果。
5. **禁止**为让流程图闭合而补不存在的关联边；缺失就写 `Unknown` 节点。

### 3.3 命名相似的实现建议（可选，v0.2 可只做共现）[设计]

若实现 L2，建议只做保守匹配：
- 取按钮文本与 `path` 最后一段，做小写包含判断（如"导入" ↔ `/import`）。
- 中文按钮需映射表（导入/导出/删除/编辑/新增 → import/export/delete/update/create），映射表写进 Skill，不硬编码进 Core 业务判断。
- 每条 L2 关联必须写 `basis`，且 `confidence` 不得高于 `medium`。

---

## 4. 推断记录机制（Inference Record）

每条推断关联必须是一条独立 Evidence（`02` §5），并包含：

```jsonc
{
  "evidence_id": "ev_inf_007",
  "evidence_type": "DOM",
  "source": "out/pages/P002.json.buttons[7] + network[3]",
  "page_id": "pg_2b90…",
  "api_id": "api_3d77…",
  "timestamp": "2026-11-27T08:05:00.000Z",
  "observation": "按钮‘删除’与 DELETE /api/system/user/{id} 同页出现，命名相似",
  "capture_method": "agent_inference",
  "evidence_level": "E3",
  "confidence": "low",
  "verification_status": "auto_inferred",
  "related_entities": [
    { "entity_type": "function", "entity_id": "fn_9c10…", "relation": "supports" },
    { "entity_type": "api", "entity_id": "api_3d77…", "relation": "candidate" }
  ],
  "basis": "同页共现 + 路径含 delete + 按钮文本命中危险词表",
  "verification_plan": "测试环境受控点击一次并抓包；或查前端事件绑定与后端权限标识",
  "active": true,
  "conflicts_with": []
}
```

必填规则：
- `evidence_level = E3` → `basis`、`verification_plan`、`confidence` 必填。
- `verification_status = human_confirmed` / `human_rejected` → `verified_by`、`verified_at` 必填，确认需给出 E2 `source`。
- E4 → `observation` 只能是"未观察到…"，不得写成否定事实（"该按钮不触发接口"是断言，不是未知）。

---

## 5. 冲突证据处理

### 5.1 典型冲突场景

场景 A：Agent 推断"删除按钮触发 `DELETE /user/{id}`"（L2/E3）。人工核验发现实际触发 `POST /user/remove`（L4/E2）。

处理：
1. 新建 `ev_human_021`（E2，`human_confirmed`，来源=测试环境抓包记录）。
2. 旧 `ev_inf_007` 保留，`active=false`，不删除、不改写 `observation`。
3. 两条互写 `conflicts_with`。
4. `fn_9c10…` 进入冲突集（`conflicts_with` + `active:false`），直到人工写 `supersedes` 指向新证据；不新增 status 值。
5. 报告同时呈现："曾推测 X（E3），后核验为 Y（E2），分歧点=接口路径与动词，已由 Z 确认"。

场景 B：两次扫描对同一 URL 观察到不同按钮集合（页面状态依赖登录角色）。

处理：
1. 两条 DOM Evidence 都保留，各自带 `timestamp` 与 `scan_id`。
2. 页面进入冲突集（`conflicts_with` + `active:false`），`related_pages`/按钮集合按扫描实例分组。
3. 报告写"不同条件下观察到不同结构"，不覆盖旧值。

### 5.2 冲突不覆盖原则（重申 `02` §5.4）

```text
旧结论永远保留 → 新证据追加 → 双向 conflicts_with → 实体进入冲突集（active:false）→ 人工核验后可 supersedes
```

---

## 6. 五个问题的标准回答模板（Agent 必须逐条填）

对每条 Function → API 关联，Skill 应要求 Agent 输出：

```markdown
### 关联：fn_import_ui → api_order_import

1. **功能从哪发现？** DOM 按钮"导入" [E1, ev_dom_071, P002.json.buttons[4]]
2. **为何认为 API 有关？** 同页共现 + 路径命名相似 [E3/L2, ev_net_088, ev_inf_007]
3. **观察还是推断？** UI 入口是观察(E1)；关联是推断(E3)
4. **是否人工确认？** 否 [verification_status=auto_inferred]
5. **哪些环节未验证？** 点击行为(E4)、上传格式(E4)、后端写入结果(E4)、权限(E4)
```

这五问缺一不可；缺第 5 问的报告视为不合格。

---

## 7. 与 Skill 现有内容的关系 [设计]

当前 `skills/web-recon/SKILL.md` 已具备：
- 第 7 节"发现页面之间的业务关系"（E1 线索/E3 线索/E4）
- 第 8 节"整理业务流程"（双通道、UNKNOWN 节点）
- 第 9 节 E1–E4 分级
- 第 10 节区分事实/推测/未知

v0.2 的 Skill 应做**增量补充**，不重写：
1. 增加"关联证据等级 L0–L4"表，明确当前最高 L2。
2. 增加"同页共现 ≠ 因果"的硬性禁令。
3. 增加"五个问题的标准回答模板"作为报告必填段。
4. 增加"冲突证据并存"的处理约定。

---

## 8. 未解决的设计争议 [尚需确认]

1. L2 命名相似匹配是否要在 Core 实现？本文建议 v0.2 只做 L1（共现），L2 交给 Agent，避免误报。
2. ~~`confidence` 数值锚点？~~ **已冻结**：枚举 `unknown/low/medium/high`，不使用数值概率（见 `08` §4.1）。
3. 交互级证据（L3）的采集若未来开放，如何保证不触发危险操作？应在 v0.4 单独设计受控交互白名单，本文不涉及。
4. 冲突记录是否会无限膨胀？建议 `06_Open_Issues` 定期人工归档，但不删除 Evidence。
