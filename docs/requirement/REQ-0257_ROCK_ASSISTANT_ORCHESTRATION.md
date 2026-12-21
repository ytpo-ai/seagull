# Requirement: REQ-0257_ROCK_ASSISTANT_ORCHESTRATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0257 |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) / [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [TASK_MANAGEMENT_OPTIMIZATION_PLAN](../plan/TASK_MANAGEMENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-183bb82d-a2df-40e8-adec-d83a256e5990 |
| 状态 | draft |
| 创建日期 | 2026-12-22 |
| 最后更新 | 2026-12-22 |

## 2. 需求描述

### 2.1 背景

thin-relay「壳」会话以「执行 bot」身份启动，编排/调度过程污染执行 bot 会话；壳与执行身份未解耦。

### 2.2 目标

thin-relay「壳」由「个人专属助理」（每员工一名）启动；不管任务派给哪个执行 bot，都固定由专属助理拉起壳。执行 bot 只在子执行器（Codex/DSH/OpenCode）里执行任务，不拥有壳会话。

### 2.3 验收条件

- [ ] 点击执行后，thin-relay 壳会话以个人专属助理身份启动（非执行 bot）。
- [ ] 子执行器的实际执行身份仍为执行 bot（LLM 用量/记忆记执行 bot）。
- [ ] 任务事件仍能关联 taskId + 执行 bot，任务详情可查执行轨迹。

## 3. 技术方案摘要

见 [PLAN-0304 §5.3](../plan/TASK_MANAGEMENT_OPTIMIZATION_PLAN.md)。核心：`launchSession` 的 `agentOptions.agentId` 从执行 bot 改为专属助理；委派层解耦「壳身份」与「执行身份」，执行 bot 身份显式透传给子执行器。

### 影响范围

- **Rock**：`rock-tasks`、`subagent`/`tool-subagent`/`subagent-*`、`seagull-identity`。
- **风险**：需先验证子执行器身份是否从壳继承，必要时补显式透传。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0257_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 专属助理粒度：每员工一名（沿用既有模型），负责拉起该员工所有执行 bot 的壳。
