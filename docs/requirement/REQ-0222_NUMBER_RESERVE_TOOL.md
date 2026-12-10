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

新增 `builtin.work.number.reserve` 工具：按 `projectId` 隔离、MongoDB 原子自增分配编号，支持可选 `init` 初始化，经 MCP `tools/call`（及可选 REST 端点）暴露。

### 2.3 验收条件

- [ ] `number_counters` 集合存在，`{ projectId, kind }` 联合唯一
- [ ] `reserve({projectId, kind, count, init})` 返回 `{ projectId, kind, startSeq, endSeq, numbers }`，编号格式 `PLAN-{seq}` / `REQ-{seq}`（补零 4 位）
- [ ] 首次 `init=221, count=1` → 返回 `REQ-0222`；再次 `count=1` → `REQ-0223`（init 仅首次生效）
- [ ] 计数器已存在时传入 `init` 不重置（幂等安全）
- [ ] 并发调用（同 projectId+kind）返回的编号不重复（原子自增）
- [ ] `builtin.work.number.reserve` 经 MCP `tools/list` / `tools/call` 可正常暴露与执行（`builtinForAllBots: true`）
- [ ] `count` 缺省 1、上限 100；`kind` 非 `plan`/`requirement` 报错；`projectId` 空报错

## 3. 技术方案摘要

见 plan 文档 §5.1（文件级指导 + 契约细节）。核心：

- 原子自增用 **pipeline update**：`findOneAndUpdate({projectId, kind}, [{$set: {seq: {$add: [{$ifNull: ['$seq', init ?? 0]}, count]}}}], {upsert: true, new: true})`，一次覆盖 insert/existing，避免 `$inc`+`$setOnInsert` 同字段冲突。
- 复用现有工具链路：`builtin-tool-definitions` → `builtin-tool-catalog` → `tool-execution-dispatcher` → `NumberToolHandler` → `NumberReserveService` → counter model；MCP 暴露由 `tool-registry` 投影自动完成。

### 影响范围

- **后端**：agents 服务 work-queue 模块 + tools/builtin。
- **前端**：无。
- **数据库**：新增 `number_counters` 集合。
- **API**：MCP 工具 `builtin.work.number.reserve`；可选 `POST /api/v1/numbers/reserve`。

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
- `projectId` 本版只做非空校验，跨服务存在性校验列为后续。
