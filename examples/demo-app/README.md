# Acme Inventory Demo（虚构演示站）

这是一个**完全虚构**的静态单页应用，用于演示和测试 `web-recon` 的页面结构采集功能。
所有公司名、客户名、邮箱、地址、商品与订单数据均为示例，**与任何真实企业无关**，请勿用于真实业务。

## 启动

```bash
node examples/demo-app/serve.mjs
# 或
npm run demo
```

默认监听 `http://127.0.0.1:8080`，可用环境变量覆盖端口：

```bash
PORT=9090 node examples/demo-app/serve.mjs
```

服务仅依赖 Node 内置 `node:http`，无第三方依赖。日志只打印 `method + path`。

## 页面清单（hash 路由）

| 路由 | 页面 |
|---|---|
| `#/dashboard` | 仪表盘：统计卡片 + 最近订单表 |
| `#/users` | 用户管理：6 列表格 + 搜索框 + 分页控件 + 新增/编辑/删除 |
| `#/items` | 商品管理：表格 + 弹窗表单（新增/编辑） |
| `#/orders` | 订单列表：表格 + 行内“查看”链接 |
| `#/orders/detail?id=1` | 订单详情：只读信息区 + 明细表 |
| `#/settings` | 系统设置：输入框 + 开关 |



## 模拟 API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/users` | 分页用户列表 |
| GET | `/api/items` | 分页商品列表 |
| GET | `/api/orders` | 分页订单列表 |
| POST | `/api/auth/login` | 假登录，返回虚构 token |

统一返回形状：`{ data: { page, total, records, rows }, errcode, errmsg }`。
分页可用 `?page=1&pageSize=10` 控制。

## 说明

- 页面上的按钮（新增/编辑/删除/搜索/提交）点击后仅弹出 `alert`，**不会写入任何数据**。
- 登录表单仅做前端假校验，不登录也可浏览全部页面。
- 该页面刻意包含“危险按钮”文本（删除/新增/导出等），用于测试风险识别能力。
