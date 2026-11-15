# Plan: ROCK_ONBOARDING_BOT_MGMT_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 需求管理 ID | — |
| 所属项目 | — |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-15 |

## 2. 背景

产品侧已确认两条决策：

- **D-035 专属助理 + onboarding**：新员工开账号即分配专属助理（复用 `human-exclusive-assistant`），专属助理作为入职引导人，在 Rock 内以可见 LLM loop 引导安装工具/申请账号。
- **D-036 agent bot 管理统一**：Rock「Agent Bot 管理」面板升级为三来源统一清单（云端认领 / 本地自定义 / 专属助理）+ 权限矩阵。

同时固化 `workspace/rock/docs/rules/UI.md` 作为 UI 规范：本次所有 UI 改动复用 `ui-primitives` + `--dsw-*` token，禁裸 HTML。

## 3. 目标

1. bot 管理面板：三来源统一清单 + 来源列 + 权限矩阵 + 锁定扩展（绑定+删除）+ 工具已装/未装联动。
2. 恢复专属助理会话 UI（局部解禁 + 收敛为「与专属助理的对话」）。
3. 专属助理 preset + 入职流程 skill（检测 + 安装缺失工具）。
4. Seagull 侧：新增员工自动分配专属助理 + `onboardingStatus` 状态机。

## 4. 执行步骤

1. [ ] 阶段一 REQ-009：bot 管理统一清单 + 权限矩阵 + 锁定 + 工具联动（纯 Rock，套 UI 规范）。
2. [ ] 阶段二 REQ-010：恢复专属助理会话 UI。
3. [ ] 阶段二 REQ-011：专属助理 preset + 入职流程 skill + 工具安装。
4. [ ] 阶段二 REQ-012：Seagull 自动分配 + onboardingStatus + 触发。
5. [ ] 验证（测试 + build + 手动 boot 观察）+ 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-009 | bot 管理统一清单 + 权限矩阵 + 锁定 + 工具联动 | [CONNECTOR_REQ-009_BOT_MGMT_UNIFIED](../requirement/CONNECTOR_REQ-009_BOT_MGMT_UNIFIED.md) | done |
| REQ-010 | 恢复专属助理会话 UI | [CONNECTOR_REQ-010_ASSISTANT_SESSION_UI](../requirement/CONNECTOR_REQ-010_ASSISTANT_SESSION_UI.md) | done |
| REQ-011 | 专属助理 preset + 入职 skill + 工具安装 | [CONNECTOR_REQ-011_ASSISTANT_PRESET_SKILL](../requirement/CONNECTOR_REQ-011_ASSISTANT_PRESET_SKILL.md) | in-progress |
| REQ-012 | Seagull 自动分配 + onboardingStatus | [CONNECTOR_REQ-012_SEAGULL_AUTO_ASSIGN](../requirement/CONNECTOR_REQ-012_SEAGULL_AUTO_ASSIGN.md) | done |
| REQ-013 | Rock 首次启动添加 connector key | [CONNECTOR_REQ-013_ROCK_ONBOARDING_KEY](../requirement/CONNECTOR_REQ-013_ROCK_ONBOARDING_KEY.md) | done |

## 6. 关键影响点

- **Rock 仓库（`workspace/rock`）**：`rock-bot-manager`（统一清单/权限/锁定）、`rock-tool-inventory`（安装动作）、`rock-app/cordis.patch.yml`（会话 UI 解禁）、新增专属助理 preset/skill。
- **Seagull 后端**：`employee` 创建逻辑 + `onboardingStatus` + connector key 触发。
- **文档**：`docs/feature/CONNECTOR.md` 追溯表 + 本 plan + 4 个 requirement。

## 7. 风险与依赖

- **会话 UI 解禁反噬**：恢复 `ui-chat`/`ui-conversation`/`ui-approval` 需逐行核对 cordis 依赖，避免重新暴露任意聊天（依赖 REQ-006 禁用清单）。
- **专属助理自跑 loop vs thin-relay**：需独立 preset/persona；shell 安装工具需 sandbox/权限考量。
- **端到端依赖**：onboarding 需 REQ-012（Seagull）先就绪。
- **UI 规范落地**：`docs/rules/UI.md` 为本次开发约束，复用 `ui-primitives`，不裸写 HTML。

## 8. 备注

- 分支：Rock 仓库沿用 `rock/connector-client`；文档改动在 Seagull 仓库。
