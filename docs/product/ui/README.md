# UI 描述文档（docs/product/ui/）

> 本目录承载 **UI 描述文档**：描述界面的信息架构（IA）、页面/路由、导航层级、列表/表单形态、关键交互、状态呈现与数据契约。
> 定位：`docs/product/` 是「为什么做 / 做什么」的产品真相源，`docs/product/ui/` 是其「界面长什么样」的 UI 侧表达，**被 product 文档引用**。

## 组织原则

- 一份 UI 描述文档对应一个 **2级功能**（或一个界面域），描述该功能在界面上的确定性形态。
- UI 描述文档**不重复定义产品事实**（枚举/状态机/字段仍以 `docs/product/` 为真相源），只描述这些事实在界面上的**呈现**。
- 产品文档（全局文档，或规划中的 2级功能产品文档 `docs/product/<2级功能>.md`）在「关联」章节引用对应 UI 描述文档，保持 product ↔ ui 双向可追溯。

## 目录结构

| 文件/目录 | 定位 |
|---|---|
| `README.md` | 索引 + UI 描述文档规划（本文件） |
| `_TEMPLATE.md` | UI 描述文档模板 |
| `ROCK_MANAGEMENT.md` | Rock 管理（Seagull 端监控页，卡片形态） |

## 已收录 UI 描述文档

| 界面域 | 文档 | 关联产品文档 | 状态 |
|---|---|---|---|
| Rock 管理 | [`ROCK_MANAGEMENT.md`](./ROCK_MANAGEMENT.md) | `../CONNECTOR_CLIENT_AND_GATEWAY.md` | ⚠️ 待确认 |
| Agent Skill（技能管理） | [`AGENT_SKILL.md`](./AGENT_SKILL.md) | `../feature/AGENT_SKILL.md`（product 层待建） | ⚠️ 待确认 |
| 工作队列（任务列表 / 看板） | [`WORK_QUEUE.md`](./WORK_QUEUE.md) | `../TASK_LIST.md` | ⚠️ 待确认 |
| Rock 任务面板（看板） | [`ROCK_TASK_PANEL.md`](./ROCK_TASK_PANEL.md) | `../TASK_LIST.md` · `../CONNECTOR_CLIENT_AND_GATEWAY.md` | ⚠️ 待确认 |
| MCP 工具配置（MCP Tool Client） | [`MCP_TOOL_CLIENT.md`](./MCP_TOOL_CLIENT.md) | `../../feature/AGENT_TOOL.md`（product 层待建） | ⚠️ 待确认 |

## 与产品文档的关系

```
docs/product/                        ← 产品真相源（定位/决策/确定性事实）
├─ POSITIONING.md · DECISIONS.md · ENUMS_AND_STATES.md …（全局文档，现有）
├─ <2级功能>.md                    ← 2级功能产品文档（根目录，规划中，待建）
└─ ui/                               ← UI 描述文档（被 product 引用）
   └─ <2级功能>.md
```

## 约定

1. 文件命名：`<2级功能>.md`，与 product 根目录的 `<2级功能>.md` 一一对应；多界面功能可拆 `<2级功能>_<界面>.md`。
2. UI 描述文档顶部标注关联产品文档；产品文档「关联」章节回链 UI 描述文档。
3. 视觉/通用交互规则遵循 `docs/rules/UI.md`（权威）与 `docs/guide/FRONTEND_GUIDELINE.md`，UI 描述文档只写本界面的确定形态，不重复通用规则。
4. 界面枚举/层级/状态呈现若与产品定义漂移，以产品文档为真相源，交由 `docs/skill/product-ui-consistency.md` 审计检出。
