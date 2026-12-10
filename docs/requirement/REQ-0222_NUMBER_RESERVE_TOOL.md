# Requirement: REQ-0222_NUMBER_RESERVE_TOOL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0222 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [NUMBER_RESERVE_TOOL_PLAN](../plan/NUMBER_RESERVE_TOOL_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-12-11 |
| 最后更新 | 2026-12-11 |

## 2. 需求描述

### 2.1 背景

plan / requirement 全局编号（`PLAN-<NNNN>` / `REQ-<NNNN>`）目前依赖 `docs/*/_INDEX.md` 文件，跨 workspace 无法串行登记，并行会撞号。需要一个 seagull 侧的集中编号工具，按项目原子分配，作为权威源。

### 2.2 目标

新增 `builtin.work.number.reserve` 工具：计数器落在 `projects` 集合（`planSeq`/`reqSeq`）、MongoDB 原子自增分配编号，支持可选 `init` 初始化，经 MCP `tools/call` 暴露；**agent bot 只能对自己绑定项目 reserve**。

### 2.3 验收条件

- [ ] `projects` 集合含 `planSeq` / `reqSeq` 字段（缺省 0）
- [ ] root 端点 `POST /api/projects/:id/reserve-number` 可按 kind 原子分配
- [ ] `reserve` 返回 `{ projectId, kind, startSeq, endSeq, numbers }`，格式 `PLAN-{seq}` / `REQ-{seq}`（补零 4 位）
- [ ] 首次 `init=221, count=1` → 返回 `REQ-0222`；再次 `count=1` → `REQ-0223`（init 仅字段为 0/不存在时生效）
- [ ] 计数字段已存在时传入 `init` 不重置（幂等安全）
- [ ] 并发调用（同项目同 kind）返回编号不重复（原子自增）
- [ ] `builtin.work.number.reserve` 经 MCP `tools/list` / `tools/call` 可正常暴露与执行（`builtinForAllBots: true`）
- [ ] **鉴权限制**：bot key 只能用 `agent.projectId`（未绑定项目报错）；project key 限定 `auth.projectId`；显式 `projectId` 与调用方项目不一致报错
- [ ] `count` 缺省 1、上限 100；`kind` 非 `plan`/`requirement` 报错

## 3. 技术方案摘要

见 plan 文档 §5.1（文件级指导 + 契约细节）。核心：

- 计数器在 root backend `projects` 集合上（`planSeq`/`reqSeq`），原子自增用 **pipeline update**：`findOneAndUpdate({_id: projectId}, [{$set: {[field]: {$add: [{$ifNull: ['$'+field, init ?? 0]}, count]}}}], {new: true})`，一次覆盖已有/无字段，避免 `$inc`+`$setOnInsert` 同字段冲突。
- 链路：root `ProjectsService.reserveNumber` + 端点 → agents `InternalApiClient.reserveNumber` → `NumberToolHandler`（解析调用方项目 + 鉴权限制）→ dispatcher → MCP `tools/call`。

### 影响范围

- **后端**：root backend projects 模块（schema + service + controller）+ agents 服务 tools/builtin + internal-api-client。
- **前端**：无。
- **数据库**：`projects` 集合新增 `planSeq`/`reqSeq` 字段（无新集合）。
- **API**：MCP 工具 `builtin.work.number.reserve` + 内部端点 `POST /api/projects/:id/reserve-number`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0222_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 编号工具只服务 docs 的 plan/requirement 编号，不与工作队列 DB 条目的 `id`（`randomUUID`）打通。
- `projectId` 由鉴权上下文解析（bot 的 `agent.projectId` / project key 的 `auth.projectId`），无需调用方显式传入；保留可选 `projectId` 参数用于显式校验（不一致则拒绝）。
