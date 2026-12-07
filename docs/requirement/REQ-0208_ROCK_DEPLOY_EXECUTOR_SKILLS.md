# Requirement: REQ-0208_ROCK_DEPLOY_EXECUTOR_SKILLS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0208 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN](../plan/SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md) |
| 所属项目 | Rock（`workspace/rock`，独立 git 仓库） |
| Agent Name | dsh |
| Agent Session | session-d86b0cd8-143b-428f-9aa3-67b925c29200 |
| 状态 | draft |
| 创建日期 | 2026-12-08 |
| 最后更新 | 2026-12-08 |

## 2. 需求描述

### 2.1 背景

Rock 部署 bot 时，执行器（dsh / codex / opencode）需要某些 Seagull skill 作为执行侧能力（当前典型是 `seagull-bot-rd-worker`）。现方案把 slug 与安装步骤写死在 3 份 `rock-config-*.md`，且靠**专属助理自己的** `skill_get` 取正文——目标 bot 身上有哪些 skill 完全不参与，无法按 skill 属性驱动。

REQ-0207 已提供云端端点 `GET /v1/bots/:agentBotId/deploy-skills`（connector key 鉴权，返回该 bot 绑定且 `deployToExecutor=true` 的 skill 完整 markdown）。本需求让 Rock 在部署时消费它。

### 2.2 目标

Rock 部署 bot 时：拉取该 bot 的「部署到执行 Agent」skill 清单，写入部署任务提示；部署会话按 `rock-config-<tool>` 的 skill 安装章节逐个安装到执行器 skill 目录；拉取失败即部署失败并给出诊断。

### 2.3 验收条件

- [ ] `resolveDeploySkills(record, botId)` 请求 `GET {baseUrl}/v1/bots/{id}/deploy-skills`，带 `authorization: Bearer {record.key}`；2xx 且 `skills` 为数组时返回该数组；非 2xx / 结构不合法 / 网络异常 → 抛错（错误信息含状态码或原因）。
- [ ] `deployBot` / `deployAll` 的每次部署在创建部署会话前都会拉取清单；拿不到 onboarding record（baseUrl/key 缺失）或拉取失败时，该 bot 部署标记为 `failed`，错误诊断写明「failed to resolve bot deploy skills: ...」，且不发起部署会话。
- [ ] 拉取成功时，部署任务提示包含 `deploySkills`（slug + name + 完整 markdown）以及「按 rock-config-<tool> 的 skill 安装章节逐个安装；清单为空则跳过」的指引。
- [ ] 清单为空（bot 无该属性的 skill）时，部署流程与当前行为一致（只部署 provider/config/MCP）。
- [ ] 部署成功时，`deployments.json` 中该 bot 记录含 `deployedSkills: string[]`（slug 列表）。
- [ ] 新增单测覆盖：URL/鉴权头正确、200 解析、非 2xx 抛错、空列表、prompt 段落包含每个 slug 与 markdown。
- [ ] Rock 侧质量检查通过（按 `workspace/rock` 既有规范：类型检查 / 相关单测 / 构建）。

## 3. 技术方案摘要

详见 [Plan §5.2](../plan/SKILL_SEED_DETECT_AND_EXECUTOR_DEPLOY_PLAN.md#52-req-0208rock-端workspacerock-独立仓库)。要点：

- 新增 `src/deploy-skills.ts`，只负责「拉清单 + 生成 prompt 段落」，不做文件写入（写入由执行器侧的 skill 安装指引完成，保留各执行器差异化路径能力）。
- `launchDeploy` 在 `agentPresets.resolve` 之前完成拉取；失败直接 `settleDeploy(..., 'failed', ...)`。
- `deployPrompt` 的清单用 `JSON.stringify(..., 2)` 附完整 markdown；`settleDeploy` 成功时持久化 slug 列表。

### 影响范围

- **后端**：无（Seagull 侧端点由 REQ-0207 提供）。
- **前端**：无（本次不改 Rock UI；`deployedSkills` 仅落库，后续可用于展示）。
- **数据库**：无；`workspace/.rock/deployments.json` 记录新增可选字段。
- **API**：消费 `GET /v1/bots/:agentBotId/deploy-skills`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0208_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0207 的端点契约；可先行按契约实现与单测，联调前确认端点已上线。
- 与 REQ-0207 同批发布，避免中间版本「部署不装 skill」。
- Rock 仓库走自己的分支与 `workspace/rock/AGENTS.md` 规范；seagull 仓库不改代码（仅本文档）。
