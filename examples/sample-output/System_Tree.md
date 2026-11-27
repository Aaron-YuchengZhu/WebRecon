# System Tree

## Menu tree

```mermaid
graph LR
  ROOT["App"]
  N1["仪表盘 Dashboard"]
  ROOT --> N1
  N2["用户管理 Users"]
  ROOT --> N2
  N3["商品管理 Items"]
  ROOT --> N3
  N4["订单中心 Orders"]
  N3 --> N4
  N5["订单列表"]
  N3 --> N5
  N6["订单详情"]
  N3 --> N6
  N7["系统设置 Settings"]
  ROOT --> N7
```

## Flat menu

| Name | Depth | Route |
|---|---|---|
| 仪表盘 Dashboard | 0 | #/dashboard |
| 用户管理 Users | 0 | #/users |
| 商品管理 Items | 0 | #/items |
| 订单中心 Orders | 1 |  |
| 订单列表 | 1 | #/orders |
| 订单详情 | 1 | #/orders/detail?id=1 |
| 系统设置 Settings | 0 | #/settings |

## Pages

| ID | Title | Route | Risk | Tables | Fields | Buttons |
|---|---|---|---|---|---|---|
| P001 | Acme Inventory Demo | #/dashboard | A | 5 | 13 | 1 |
| P002 | Acme Inventory Demo | #/users | C | 5 | 13 | 18 |
| P003 | Acme Inventory Demo | #/items | C | 5 | 13 | 8 |
| P004 | Acme Inventory Demo | #/orders | B | 5 | 13 | 4 |
| P005 | Acme Inventory Demo | #/orders/detail?id=1 | A | 5 | 13 | 1 |
| P006 | Acme Inventory Demo | #/settings | B | 5 | 13 | 3 |
| P007 | Acme Inventory Demo | #/orders/detail?id=2 | A | 5 | 13 | 1 |
| P008 | Acme Inventory Demo | #/orders/detail?id=3 | A | 5 | 13 | 1 |

## Page relationships (inferred)

```mermaid
graph LR
  P1["P001 Acme Inventory Demo"]
  P2["P002 Acme Inventory Demo"]
  P3["P003 Acme Inventory Demo"]
  P4["P004 Acme Inventory Demo"]
  P5["P005 Acme Inventory Demo"]
  P6["P006 Acme Inventory Demo"]
  P7["P007 Acme Inventory Demo"]
  P8["P008 Acme Inventory Demo"]
  P1 -. "shared 18 columns" .-> P2
  P1 -. "shared 18 columns" .-> P3
  P1 -. "shared 18 columns" .-> P4
  P1 -. "shared 18 columns" .-> P5
  P1 -. "shared 18 columns" .-> P6
  P1 -. "shared 18 columns" .-> P7
  P1 -. "shared 18 columns" .-> P8
  P2 -. "shared 18 columns" .-> P3
  P2 -. "shared 18 columns" .-> P4
  P2 -. "shared 18 columns" .-> P5
  P2 -. "shared 18 columns" .-> P6
  P2 -. "shared 18 columns" .-> P7
  P2 -. "shared 18 columns" .-> P8
  P3 -. "shared 18 columns" .-> P4
  P3 -. "shared 18 columns" .-> P5
  P3 -. "shared 18 columns" .-> P6
  P3 -. "shared 18 columns" .-> P7
  P3 -. "shared 18 columns" .-> P8
  P4 -. "shared 18 columns" .-> P5
  P4 -. "shared 18 columns" .-> P6
  P4 -. "shared 18 columns" .-> P7
  P4 -. "shared 18 columns" .-> P8
  P5 -. "shared 18 columns" .-> P6
  P5 -. "shared 18 columns" .-> P7
  P5 -. "shared 18 columns" .-> P8
  P6 -. "shared 18 columns" .-> P7
  P6 -. "shared 18 columns" .-> P8
  P7 -. "shared 18 columns" .-> P8
```

_Shared column names are a hint, not proof of a shared data source._
