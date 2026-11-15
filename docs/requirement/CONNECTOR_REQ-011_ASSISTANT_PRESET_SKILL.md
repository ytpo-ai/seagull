# Requirement: CONNECTOR_REQ-011_ASSISTANT_PRESET_SKILL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | CONNECTOR_REQ-011 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_ONBOARDING_BOT_MGMT_PLAN](../plan/ROCK_ONBOARDING_BOT_MGMT_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-15 |
| 最后更新 | 2026-11-15 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

专属助理需以 DSH agent loop 亲自引导新员工（安装工具、申请账号），区别于 thin-relay「只委派不思考」。需要独立的专属助理 preset/persona + 入职流程 skill。

### 2.2 目标

1. 专属助理 preset/persona：自己跑 loop + shell 工具，不委派 codex。
2. 入职流程 skill：检测 agent 工具 + 安装缺失工具（当前范围）。
3. `rock-tool-inventory` 扩展「安装」动作（或由 skill 驱动 shell 安装）。
4. 默认工具清单 codex + pi（可配置模板）。

### 2.3 验收条件

- [ ] 专属助理 preset 可启动，具备 shell 工具与入职 skill。
- [ ] 入职 skill 能检测已装工具、对缺失工具发起安装（询问同意）。
- [ ] 安装过程在会话内可见（流式 + 结果）。
- [ ] 相关单测通过；`build` 通过。

## 3. 技术方案摘要

- 新增专属助理 preset（挂 persona + shell + 入职 skill），替换/并存于 thin-relay。
- 入职 skill：检测（复用 `rock-tool-inventory` 探测）→ 安装缺失（shell 执行安装命令）。
- `rock-tool-inventory` 增加只读「安装」能力（Remote 暴露 install 动作，或由 skill 直接 shell）。

### 影响范围

- **Rock 仓库**：新增专属助理 preset/skill；`rock-tool-inventory`（安装动作）。
- **Seagull 后端**：无（默认工具清单由 REQ-012 下发）。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/CONNECTOR_REQ-011_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 风险：shell 安装工具需 sandbox/权限考量；「装 codex 无法委派 codex」需 DSH 自跑 shell。
