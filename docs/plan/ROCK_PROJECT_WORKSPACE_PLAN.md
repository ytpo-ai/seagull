# Plan: Rock 任务会话按项目落到工作区（Project slug）

## 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0231 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | — |
| 优先级 | — |
| 创建日期 | 2026-11-18 |

> 版本：v1
> 日期：2026-11-18
> 关联 Feature：[CONNECTOR](../feature/CONNECTOR.md)
> 仓库：`app/backend`（seagull 根后端 + agents 网关）· `workspace/rock`（ConnectorClient，clone `deepseek-ai/deepseek-harness`）
> 前置：[REQ-0072 Rock 本地工作空间](../requirement/REQ-0072_ROCK_WORKSPACE.md) · [REQ-0073 每任务 JSONL 归档](../requirement/REQ-0073_TASK_JSONL_ARCHIVE.md)

## 1. 背景

Rock 已具备本地工作空间（`<root>/tasks/` 全局 + `projects/<projectId>/tasks/` 项目），归档文件层已经按 `projectId` 区分目录。但**会话工作目录（cwd）仍对所有任务统一设为 workspace root**，且通过 `agents.create({ meta: { cwd } })` 直接创建的会话**不会在运行期挂到任何 DSH 工作区**（DSH 仅在启动 bootstrap 时按 cwd 分组，运行期新建会话默认进「未分组」）。

因此，无论任务是否属于某个 seagull project，其执行会话都落在同一处 / 「未分组」。需要让任务执行根据 projectId 落到「默认工作区（无项目） / 项目工作区（有项目）」。

## 2. 目标

1. 给 seagull `Project` 定义增加 `slug` 字段，作为项目的目录名 / URL 标识（`name` 自动生成 + 手动覆盖）。
2. 把 `slug` 从 `/projects` 端点 → agents 网关 → rock 透传；rock 用 `slug` 作为项目目录名（不再用 ObjectId）。
3. `launchSession` 按 `task.projectId` 区分会话 cwd：无项目 → workspace root；有项目 → `projects/<slug>/`。
4. 会话创建后挂到对应 DSH 工作区（`workspaceRegistry.create` + `attachSession`），使其立即归入正确分组（消除「未分组」）。
5. 归档 header 的 `cwd` 同步为实际会话 cwd。

## 3. 已确认取舍

- **目录名用 slug**：`projects/<slug>/tasks/`，slug 可读且与现有 `workspace/projects/life_script/` 对齐。
- **slug 生成**：`name` 自动生成 + 允许手动覆盖；中文名 slugify 为空时留空，rock 回退 `projectId`（ObjectId）作目录名。
- **存量项目迁移**：不需要。存量无 slug 的项目回退 ObjectId 目录名，直到后续手动补 slug。
- **projectId → slug 映射**：rock 侧通过 `syncProjects` 维护 `id → slug` 映射，`resolveTaskPath`/`resolveProjectDir` 内部解析（不改 task DTO）。
- **项目同步时机**：rock 启动时 + 定时轮询 `GET /v1/connectors/gateway/projects` 同步 slug 映射与目录。

## 4. 设计

### 4.1 数据流

```
seagull Project.slug ──GET /projects──▶ internal-api-client.listProjects ──▶
  connector-gateway.pollProjects { id, name, slug } ──▶ rock-workspace.syncProjects
                                                              │
                                        projects/<slug>/tasks/ 目录 + id→slug 映射
                                                              │
   task.projectId ──▶ resolveProjectDir(projectId) ──▶ projects/<slug>/  (会话 cwd)
```

### 4.2 目录结构（slug 版）

```
<workspaceRoot>
├── tasks/                         # 无 projectId 的全局任务（默认工作区）
│   └── <taskId>.jsonl
└── projects/
    └── <slug>/                    # 项目工作区（会话 cwd）
        └── tasks/
            └── <taskId>.jsonl
```

### 4.3 slug 生成规则

- slugify：`name` 小写化，非 `[a-z0-9]` 字符替换为 `-`，连续 `-` 折叠，去首尾 `-`。
- 空结果（如纯中文名）→ slug 留空，rock 回退 `projectId`。
- 唯一性：稀疏唯一索引；create/update 时校验冲突。

### 4.4 launchSession 会话归属

- cwd = `task.projectId ? resolveProjectDir(task.projectId) : rootPath()`。
- 创建会话后：`workspaceRegistry.create(cwd)` → `attachSession(sessionId)`，挂到 DSH 工作区。

## 5. Requirement 拆解

| Requirement | 简述 |
|-------------|------|
| [REQ-0080 项目 slug + 会话落项目工作区](../requirement/REQ-0080_PROJECT_SLUG_WORKSPACE.md) | Project.slug 字段 + slug 透传 + rock 用 slug 建目录 + launchSession 项目感知 cwd + DSH 工作区挂载 |

## 6. 影响点

- **后端（seagull 根后端）**：`shared/schemas/project.schema.ts`、`modules/projects/dto/project.dto.ts`、`modules/projects/projects.service.ts`。
- **后端（agents 网关）**：`modules/tools/internal-api-client.service.ts`、`modules/connectors/gateway/connector-gateway.service.ts`。
- **rock**：`packages/rock/rock-workspace`（types/service）、`packages/rock/rock-tasks`（index/work-records）。
- **API**：`GET /projects` 与 `GET /v1/connectors/gateway/projects` 响应增加 `slug`（非破坏性）。
- **数据库**：`projects` 集合新增 `slug` 字段（稀疏唯一索引）。

## 7. 风险与依赖

- **中文名 slugify 为空**：需手动提供 slug，否则回退 ObjectId 目录名。
- **slug 变更导致目录漂移**：历史归档目录名随 slug 变化，`TaskArchiveStore.replay` 按新 slug 扫描会找不到旧目录；本期不迁移存量，接受该风险。
- **cwd 符号链接**：`workspaceRegistry.create` 用 realpath 规范化，若 cwd 含软链，会话 header cwd 与 workspace path 可能不一致导致 `attachSession` 失败；rock 工作空间默认无软链，风险低。
- **依赖 `workspaceRegistry`**：rock 合成由 `web-app` bundle 挂载 `@deepseek-ai/dsh-workspace`，`rock-tasks` 经 `ctx.get('workspaceRegistry')` 读取（可选服务，缺失时降级为仅设 cwd 不挂载）。
