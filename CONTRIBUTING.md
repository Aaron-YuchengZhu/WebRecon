# 贡献指南

欢迎提交 Issue 与 Pull Request。请先阅读本文，尤其是"禁止提交的内容"与"脱敏自查清单"。

## 1. 报告 Issue

提交前：

1. 搜索现有 Issue，避免重复。
2. 使用**去标识化**的最小复现：不要贴真实企业名、真实域名、内网 IP、端口、账号、Cookie、Token。
3. 示例统一使用 `127.0.0.1:9222`（调试端口）与 `127.0.0.1:8080`（被测应用）；示例数据用 `users` / `items` / `orders` 这类中性词。

Issue 请包含：

- 环境：Node 版本、操作系统、浏览器及版本。
- 复现步骤（命令 + 参数）。
- 期望结果与实际结果。
- 相关日志（**先脱敏**）：去掉真实主机、查询参数值、请求头值。
- 若涉及安全边界或漏洞，请改用 `SECURITY.md` 的私密渠道，**不要**开公开 Issue。

## 2. 提交 PR

流程：

1. Fork 仓库，从 `main` 切出分支（如 `fix/queue-retry`）。
2. 修改代码 / 文档，保持改动聚焦。
3. 本地运行测试：`npm test`。
4. 提交 Pull Request，说明动机、变更点、验证方式。

PR 约定：

- 一次 PR 只做一件事；纯格式化/无关重构请单独提交。
- 新增行为需附带 `node:test` 用例（放在 `tests/`，**不需要**真实浏览器；纯函数优先）。
- 涉及命令行为或输出格式的改动，同步更新 `docs/` 下对应文档。
- 不要在 PR 中附带 `out/`、截图、HAR、日志等探索产物。

## 3. 代码风格

- **ESM**：所有源码使用 `.mjs` 与 `import`/`export`，不引入 CommonJS。
- **零依赖优先**：优先使用 Node 18+ 内置能力（`node:fs`、`node:path`、`node:test`、原生 `fetch`、`WebSocket`）。新增第三方依赖需在 PR 中说明必要性，并默认预期被拒。
- **测试**：使用 `node:test` + `node:assert`，不引入测试框架。
  ```bash
  npm test
  # 等价于：node --test tests/
  ```
- 命名与结构遵循现有模块划分（`core` / `browser` / `inspector` / `discovery` / `network` / `crawler` / `export`）。
- 不做与任务无关的"顺手重构"；不为不可能发生的场景添加防御性代码。
- 注释只解释"为什么"，不复述代码。
- 两个空格缩进、单引号、保留分号，与现有文件保持一致。

## 4. 禁止提交的内容

**绝不**提交：

- 真实组织、人员、部门、项目名称，内网 IP、真实域名、真实端口。
- 任何商业软件/ERP 产品名称，以及具体行业业务术语（如某类单据的处理规则、编号构成方式、字段之间的对照关系）。
- 真实站点的抓取产物（`out/`、`output/`、`*.har`、截图、`.jsonl` 日志）。
- 凭证类内容：Cookie、Authorization、Token、私钥、`.env` 文件。
- 含个人信息的页面文本、表单数据、响应体样本。

`out/`、`output/`、`*.har`、`screenshots/`、`.env*` 已在 `.gitignore` 中忽略，但**不要依赖它**——提交前请自查暂存区。

## 5. 脱敏自查清单

提交（代码 / 文档 / 测试数据 / Issue / PR）前逐项确认：

- [ ] 无真实企业、客户、项目、系统名称；示例均为通用占位（`{{系统名称}}`、users/items/orders 等）。
- [ ] 无真实域名、内网 IP、公网 IP、真实端口；示例仅用 `127.0.0.1:9222` 与 `127.0.0.1:8080`。
- [ ] 无个人姓名、邮箱、手机号、工号；必要处使用 `security@example.com` 或 `<placeholder>`。
- [ ] 无 Cookie、Token、Authorization、签名、会话 ID；URL 查询参数值已用 `***` 替换。
- [ ] 无具体行业业务术语（单据处理规则、编号构成、字段对照等）与商业软件名称。
- [ ] 测试数据为虚构（如 `alice`、`item-001`、`order-1`），且不含任何个人信息。
- [ ] 无 `out/`、`*.har`、截图、日志、`.env` 等产物被加入 Git。
- [ ] 文档中的 Mermaid / 表格示例不含真实菜单名与真实路径。
- [ ] 已运行 `git diff --cached` 人工复核每一行新增内容。
- [ ] 已运行 `npm test` 且通过。

辅助排查（暂存后执行）：

```bash
git diff --cached | Select-String -Pattern "https?://(?!127\.0\.0\.1)"
git diff --cached | Select-String -Pattern "\b(10|192\.168|172\.(1[6-9]|2[0-9]|3[01]))\.\d+\.\d+\.\d+"
```

## 6. DCO / CLA 说明

本仓库采用简化的 **DCO（Developer Certificate of Origin）** 声明，不要求单独签署 CLA。

在提交信息末尾添加签名，即表示你确认自己有权提交该贡献，并同意按本仓库的许可证（MIT）发布：

```text
Signed-off-by: Your Name <you@example.com>
```

可使用 `git commit -s` 自动附加签名。要求：

- 签名身份与 Git 配置的 `user.name` / `user.email` 一致。
- 贡献内容为你原创，或已获得原作者许可并保留其署名。
- 你理解贡献将公开，且已按第 5 节完成脱敏自查。

## 7. 行为准则

- 讨论聚焦技术问题，保持礼貌。
- 不索要、不传播他人的真实系统信息与凭证。
- 不提交用于攻击未授权系统的代码或指导。

## 8. 相关文档

- 架构：`docs/Architecture.md`
- 快速开始：`docs/Getting_Started.md`
- 安全边界：`docs/Safety.md`
- 漏洞报告：`SECURITY.md`
