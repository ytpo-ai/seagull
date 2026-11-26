# Plan: Rock 本地任务归档与工作空间

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0224 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) / [ROCK_ONBOARDING](../feature/ROCK_ONBOARDING.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | — |
| 优先级 | — |
| 创建日期 | 2026-11-17 |

> 版本：v1
> 日期：2026-11-17
> 关联 Feature：[CONNECTOR](../feature/CONNECTOR.md)
> 仓库：`workspace/rock`（ConnectorClient，clone `deepseek-ai/deepseek-harness`）
> 前置：REQ-0059（单文件 work record，本计划升级并取代其存储形态）

## 1. 背景

Rock 当前的任务记录是**单文件** `.rock/task-work-records.jsonl`（只记 turn/step/tool 6 类事件），任务列表来自云端 `GET /v1/connectors/gateway/tasks`。onboarding 只存 connector key，没有本地工作空间概念，任务会话也没有显式 cwd，任务执行过程散落在一个文件里，无法按任务/项目回看，也没有任务回执。

本计划把任务记录升级为「**一任务一 JSONL 归档**」，并引入「**本地工作空间**」作为员工所有任务的统一工作目录与归档根。

## 2. 目标

1. onboarding 首次运行时定义一个本地工作空间（类似 DSH 首用工作区），作为所有 Rock 任务的 cwd。
2. 工作空间下按「全局任务 / 项目任务」两级目录归档任务历史，项目目录与 Seagull 项目列表同步。
3. 每个任务执行创建一个 DSH 风格 JSONL 文件，记录：任务原始需求快照 + agent 执行数据 + 任务回执。
4. Rock 任务管理页分「当前任务 / 历史任务」，历史任务由本地 JSONL 渲染。
5. 执行 bot 通过 skill 直接写任务回执（不新增专用工具）。

## 3. 已确认取舍

- `workspace/tasks/` 只放**无 projectId** 的全局任务；有 projectId 的落到 `projects/<projectId>/tasks/`。
- `projects/<projectId>/` 目录名用 **projectId**（安全化），与 Seagull 项目列表同步（新增云端 projects 端点）。
- 一任务多次执行（rejected→continue）追加同一文件，每次 run 写 `run.start` 分节。
- 任务回执由执行 bot **持有 skill 直接写文件**，引擎兜底补写。

## 4. 设计

### 4.1 目录结构

```
<workspaceRoot>
├── tasks/                         # 无项目归属的全局任务
│   └── <taskId>.jsonl
└── projects/
    └── <projectId>/tasks/
        └── <taskId>.jsonl
```

### 4.2 任务 JSONL 格式（DSH 风格：header + 追加事件行，append-only）

```
{"type":"task","version":1,"taskId":"...","projectId":"...|null","createdAt":<epochMs>,"cwd":"<workspaceRoot>"}
{"type":"task.definition","timestamp":"...","data":{ /* TaskSummary 快照：id/type/title/description/status/resolution/executorId/assignee/parentId/projectId/priority/dueAt/tags */ }}
{"type":"run.start","timestamp":"...","runId":"...","botId":"...","sessionId":"..."}
{"type":"turn.start","timestamp":"...","turn":1}
{"type":"step.start","timestamp":"...","turn":1,"stepId":1}
{"type":"tool.call","timestamp":"...","toolId":"...","args":"...","stepId":1}
{"type":"tool.result","timestamp":"...","toolId":"...","ok":true,"stepId":1}
{"type":"assistant.message","timestamp":"...","turn":1,"stepId":1,"usage":{...}}
{"type":"turn.end","timestamp":"...","turn":1,"reason":"..."}
{"type":"task.receipt","timestamp":"...","data":{ /* 任务回执 */ }}
```

- 首行 header + 逐行事件，与 DSH session JSONL 同构；`task.definition` 在 `runTask` 建文件时写入（网关返回的 TaskSummary 快照，即原始需求数据）。
- 执行事件由现有 `ctx.on('session/event')` 订阅转写，在现有 6 类基础上补 `assistant/message` + token usage。
- 旧单文件 `.rock/task-work-records.jsonl` 废弃（保留不删，新记录不再写入）。

### 4.3 任务回执（skill 直接写）

- 新增 skill `rock-task-receipt`（`ctx.skills.register(...)` 内嵌注册，随 rock preset 注入执行 bot 会话），定义：何时写、回执 schema、写到哪。
- 回执 schema：`outcome`(success/failed/partial)、`summary`、`deliverables[]`、`artifactPaths[]`、`reportedBy`(botId)、`completedAt`。
- thin-relay 启动会话时把「任务上下文」（`taskId`/`projectId`/`workspaceRoot`/回执文件绝对路径）注入首条消息；bot 按 skill 用自身 `bash`/`write` 工具直接追加 `task.receipt` 行。
- 引擎兜底：会话结束 / 任务转 `awaiting-review` 时若文件无合法回执行，自动补一条最小回执（`usage` 由 session-stats 注入）。

## 5. Requirement 拆解

| Requirement | 简述 |
|-------------|------|
| [REQ-0072 Rock 本地工作空间](../requirement/REQ-0072_ROCK_WORKSPACE.md) | rock-workspace 包 + onboarding 选择步骤 + 云端 projects 端点 + 项目目录同步 |
| [REQ-0073 每任务 JSONL 归档 + 任务回执 skill](../requirement/REQ-0073_TASK_JSONL_ARCHIVE.md) | 一任务一 JSONL + 归档索引 + cwd 注入 + 回执 skill 直接写 + 兜底 |
| [REQ-0074 当前/历史双 Tab + 历史本地渲染](../requirement/REQ-0074_TASK_HISTORY_UI.md) | 任务管理页拆分 + 历史任务本地 JSONL 渲染 + 详情时间线/回执 |
| [REQ-0077 任务归档持久索引](../requirement/REQ-0077_ARCHIVE_INDEX.md) | 扁平统一索引文件（archive-index.json）+ 增量更新 + 启动 reconcile，检索不再扫文件 |

## 6. 影响点

- **后端（seagull agents app）**：新增 `GET /v1/connectors/gateway/projects?employeeId=`（镜像 `getAccessibleProjectIds` + 项目列表）。
- **rock 新包**：`@rock/rock-workspace`。
- **rock 改动包**：`rock-onboarding`（workspace 选择步骤）、`rock-tasks`（持久化 + 归档 + cwd + UI）。
- **新增 skill**：`rock-task-receipt`。
- **测试/文档**：work-records 单测重写、新包与 skill 单测、UI 快照、feature 追溯表更新。

## 7. 风险与依赖

- **cwd 注入点**：需确认 `agents.create` / SessionHeader.cwd 的注入 seam（`packages/session/working-directory`），避免会话仍跑在 rock checkout 根目录。
- **项目目录 slug**：用 projectId 作为目录名，避免项目 name 特殊字符；projectId → name 映射随 projects 端点下发。
- **历史任务索引性能**：任务量大时全量扫描需缓存索引（初版全量扫 + 内存索引，够用）。
- **并发写同一任务文件**：多次执行追加同一文件，用 `run.start`/`run.end` 分节区分；回执行以最后一次合法写入为准。
