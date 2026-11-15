# Requirement: CONNECTOR_REQ-010_ASSISTANT_SESSION_UI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-010 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

REQ-006 为把 Rock 收敛为运维观测形态，禁用了 `ui-chat`/`ui-conversation`/`ui-approval` 等会话 UI。D-035 要求专属助理以可见 LLM loop 引导新员工，需要局部恢复会话 UI，并收敛为「与专属助理的对话」（非任意 agent 聊天）。

### 2.2 目标

1. 恢复会话 UI（`ui-chat`/`ui-conversation`/`ui-approval` 局部解禁）。
2. 收敛会话入口为「与专属助理的对话」：保持 `showNewSession: false`，仅挂专属助理 preset。
3. 会话内可见执行过程（流式 + 工具调用 + 同意/审批）。

### 2.3 验收条件

- [ ] Rock 启动后能进入与专属助理的会话，看到流式执行过程。
- [ ] 无「新建任意会话/任意 agent 聊天」入口。
- [ ] 同意/审批交互可用（如安装工具前的确认）。
- [ ] `boot` 冒烟通过（解禁不引入 cordis 依赖反噬）。

## 3. 技术方案摘要

- `rock-app/cordis.patch.yml`：从禁用清单移除 `ui-chat`/`ui-conversation`/`ui-approval`（及必要依赖），保留其余禁用行。
- 收敛：保持 `ui-sidebar.showNewSession: false`；只挂专属助理 preset 作为可对话 agent。

### 影响范围

- **Rock 仓库**：`packages/bundle/rock-app/cordis.patch.yml`。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-010_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 风险：解禁会话 UI 可能重新暴露「任意聊天」，需逐行核对 cordis 依赖并 boot 冒烟。
- 依赖：REQ-011 专属助理 preset 就绪后，会话才有可对话对象。
