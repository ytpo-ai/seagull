# Plan: ROCK_TASK_RECEIPT_SKILL_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 关联 Feature 定义 | [ROCK_ONBOARDING](../feature/ROCK_ONBOARDING.md)（任务归档/回执） |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-17 |

## 2. 背景

任务回执指引当前硬编码在 `rock-tasks/src/index.ts` 的 `RECEIPT_SKILL_CONTENT` 常量里，经两条路径下发：运行时注册 `rock-task-receipt` skill + 直接拼进 `taskPrompt`。这种内联方式不便扩展（改回执格式要改代码）。

Seagull 已有正规 skill 链路：`docs/skill/*.md` → `/skills/docs/sync` → `agent_skills` → `/skills/assign` 写入 `Agent.skills` → LLM Proxy `renderSkillBlock` 在 `/v1/bots/{agentBotId}` 调用时注入。任务回执应走这条链路。

## 3. 目标

1. 新建 `docs/skill/rock-task-receipt.md`（静态回执指引，含 frontmatter）。
2. 任务执行 bot（非专属助理）创建时自动绑定回执 skill（按 slug 查 id，写入 `Agent.skills`）。
3. 重构 `rock-tasks`：删除内联 `RECEIPT_SKILL_CONTENT` / `registerReceiptSkill` / prompt 注入；`taskPrompt` 只保留动态上下文（taskId / projectId / botId / 归档路径）。

## 4. 执行步骤

| # | 步骤 | 仓库 | 交付物 |
|---|------|------|--------|
| 1 | 新建 `docs/skill/rock-task-receipt.md` | Seagull | skill 文档 |
| 2 | `createAgent` 对非专属助理 agent bot 自动追加回执 skill id（按 slug 查） | Seagull | `agent.service.ts` |
| 3 | 重构 `rock-tasks`：删内联 skill + prompt 注入，保留动态上下文 | Rock | `rock-tasks/src/index.ts` |
| 4 | 测试 + 构建 + 文档 + 提交 | 两者 | development + feature 追溯 + commit |

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0076 | 任务回执 skill 化 + 自动绑定 agent bot | [REQ-0076_ROCK_TASK_RECEIPT_SKILL](../requirement/REQ-0076_ROCK_TASK_RECEIPT_SKILL.md) | in-progress |

## 6. 关键影响点

- **Seagull**：`docs/skill/`（新 skill 文档）、`agent.service.ts`（createAgent 自动绑定）。
- **Rock**：`rock-tasks/src/index.ts`（删除内联 skill）。
- **动态路径**：skill 正文写「归档文件绝对路径见任务上下文」，`taskPrompt` 继续注入 `resolveTaskPath` 动态路径。

## 7. 风险与依赖

- **同步前置**：`findSkillIdBySlug` 查不到（skill 未 sync）时优雅跳过，不报错；skill 同步后再建 bot 才会自动带上。
- **专属助理排除**：`roleCode === 'human-exclusive-assistant'` 不绑回执 skill（助理只做 onboarding）。
- **本地自定义 bot**：Rock `rock-bot-manager` 的本地 bot 无 Seagull `Agent` 记录，其 skill 注入不在本 plan 范围（后续另行处理）。

## 8. 备注

- 分支：Rock 仓库沿用 `rock/connector-client`；文档改动在 Seagull 仓库。
