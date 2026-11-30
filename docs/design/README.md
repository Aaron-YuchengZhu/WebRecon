# WebRecon v0.2 设计文档索引

本目录收录 WebRecon v0.2 的**设计阶段产物**。本轮只做代码审查、数据结构分析、架构设计、决策冻结，**未修改任何现有代码/配置/测试/业务文件**，未实现设计中的能力，未 commit / push / tag。

**权威文档：`08-Decision_Freeze.md`。** 它冻结了五项争议、五类 ID、Evidence Model、L0–L4、三棵树、V1/V2 兼容、MCP 八 Tool、Service 依赖与实施验收。与 `01`–`07` 冲突时以 08 为准（冲突表述已标注作废）。

八份文档按依赖顺序排列；建议先读 08，再按下表读 01–07。

---

## 阅读顺序与相互关系

```text
01 现状盘点 ──► 02 核心模型 ──► 03 三种树 ──► 04 证据关联
                    │              │             │
                    └──────────────┴─────────────┘
                                   │
                                   ├──► 05 MCP 接口设计（未来 Adapter）
                                   ├──► 06 RuoYi 验证方案（测试计划）
                                   └──► 07 架构与路线（落地顺序）

08 冻结决策（权威）──► 覆盖 01–07 中的冲突表述
```

| 文档 | 回答的问题 | 前置依赖 | 关键结论 |
|---|---|---|---|
| [01-Current_Data_Model.md](01-Current_Data_Model.md) | 现在的数据长什么样？ | 无（基于真实代码） | 只有扁平 `pages/P00X.json`；无 Function/API/Evidence 实体、无稳定 ID、无关联、无 schema 版本 |
| [02-Core_Data_Model.md](02-Core_Data_Model.md) | 未来的四类实体怎么设计？ | 01 | Page/Function/API/Evidence；ID 内容派生；E1–E4 / confidence / verification_status 三概念分离；冲突不覆盖 |
| [03-Three_Trees.md](03-Three_Trees.md) | 页面树/功能树/文档树怎么建？ | 01、02 | 三种页面关系分开；功能分类默认 unknown；文档树只是索引，Core 产物只读防覆盖 |
| [04-Evidence_Linkage.md](04-Evidence_Linkage.md) | 功能怎么和 API 关联？ | 02、03 | 同页共现 ≠ 因果；L0–L4 关联等级（当前最高 L2）；五问模板；冲突并存 |
| [05-MCP_Interface_Design.md](05-MCP_Interface_Design.md) | 未来 MCP 工具长什么样？ | 01、02、03 | 8 个 Tool（合并 inspect、推迟 export）；MCP 是 Adapter 不依赖 Core；异步 task_id + 幂等去重；只读安全边界 |
| [06-RuoYi_Validation_Plan.md](06-RuoYi_Validation_Plan.md) | 用什么系统验证、怎么验收？ | 02、03、04 | RuoYi-Vue3 真实存在且活跃、MIT、v3.9.2、需本地前后端；本地虚构数据测试，7 类量化验收标准 |
| [07-Architecture_and_Roadmap.md](07-Architecture_and_Roadmap.md) | 怎么落地、分几步？ | 全部 | 复用 10 个现有模块，新增 6 个文件；v0.2 Core / v0.3 MCP / v0.4 Agent Workflow；先补身份和证据，再长树 |
| **[08-Decision_Freeze.md](08-Decision_Freeze.md)** | **最终决策是什么？**（权威） | 01–07 | 五项争议冻结；confidence 改枚举；verification_status 新五值；新增 Relation 第五实体；V1 默认/V2 显式启用不双写；L0–L4 自动≤L2；八 Tool Schema；分批实施与验收 |

---

## 三类标注贯穿全部文档

| 标注 | 含义 |
|---|---|
| **[事实]** / **[已核验]** | 来自当前真实代码或可核验的外部数据（GitHub API / README），可直接验证 |
| **[设计]** / **[新增]** / **[Agent 填]** / **[待验证]** | 未来设计或需实施/部署后确认，不是现状 |
| **[风险]** / **[缺口]** / **[尚需确认]** | 当前问题、缺失能力或需拍板的争议 |

**任何结论都不得脱离标注单独引用。** 特别是 `02`–`05`、`07` 中的实体、字段、Tool 均为设计，当前代码里不存在。

---

## 本轮边界声明

- 允许：新增本目录 8 份文档。
- 禁止且未做：修改 `src/`、`tests/`、`package.json`、现有 `README.md`、`docs/Safety.md`、`skills/web-recon/SKILL.md`；删除/移动/重命名任何文件；安装依赖；真实网站扫描；使用企业系统或数据；commit / push / tag；重置或覆盖未提交修改。
- 只读取证方式：逐行读取现有代码与产物；通过 GitHub 页面 / README / GitHub API 核验 RuoYi-Vue3 公开信息；只读 `git fetch` 对比本地与 `origin/main`（结果：完全同步，`1bd20fa`，0 ahead / 0 behind）。
- 工作区状态：v0.1.1 的 25 项未提交改动原样保留，本轮未触碰。

---

## 一句话总结

现状是一个能稳定采集、但产物互不关联的扁平工具；v0.2 的设计目标是在**不重写采集器**的前提下，补上稳定身份、四类实体、三棵可追溯的树和严格分离的证据语义，为后续 MCP 与 Agent 分析提供一致的数据基础。
