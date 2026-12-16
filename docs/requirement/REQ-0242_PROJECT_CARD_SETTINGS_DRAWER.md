# Requirement: REQ-0242_PROJECT_CARD_SETTINGS_DRAWER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0242 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-8ff136008193 |
| 关联 Commit | `35a45089` docs(plan): PLAN-0301 enhance REQ-0242 项目卡片设置抽屉收敛 + 部署默认可用；`6b287a07cb` feat(rock): 项目卡片设置抽屉收敛 + 下架启用/停止/重置 + 部署默认可用 |
| 状态 | done |
| 创建日期 | 2026-12-17 |
| 最后更新 | 2026-12-17 |

## 2. 需求描述

### 2.1 背景

当前 Rock「项目管理」面板（`rock-project-manager`）每张项目卡片 footer 有三个操作：**设置目录 / 启用·停用 / 重置密钥**，且「部署专属 bot」「任务派发」「relay 门禁」都以「项目已启用（enabled）」为前置条件。

这带来两个问题：

1. **卡片操作过多**：三处操作需要收敛为一个「设置」抽屉，只保留「目录设置」。
2. **「启用/停止」语义被误用**：本意是「专属 bot 鉴权」（项目专属 bot 能否经鉴权签名直连 Seagull LLM），但当前实现把它当成了「部署/派发」的前置门禁，导致「必须先启用才能部署专属 bot」的错误耦合。

本次把「启用 / 停止 / 重置密钥」从 UI **下架**，改为**默认部署了专属 bot 就能访问 LLM**：鉴权能力由「项目目录是否写有 `.seagull/project.json`」决定，部署专属 bot 时若缺文件则自动初始化。启用 / 停止是否设置，都不再影响 Rock 委派任务（含全局 bot 执行项目任务）。

### 2.2 目标

1. 卡片操作收敛为一个「设置」按钮，点开抽屉仅含「目录设置」。
2. 下架「启用 / 停止 / 重置密钥」按钮（连带此前计划的「确认弹窗 + 改名」一并取消）。
3. 部署专属 bot 不再要求项目启用：项目目录缺 `.seagull/project.json` 则自动初始化（幂等）。
4. 鉴权判定从「`enabled` 标志」改为「`botAuthKey` 是否可读」（项目文件优先，云端同步 key 兜底）。
5. 启用 / 停止是否设置，均不影响 Rock 委派任务与全局 bot 执行项目任务。

### 2.3 验收条件

- [ ] 项目卡片仅一个「设置」按钮，点开抽屉只有「目录设置」；不再出现「启用 / 停用 / 重置密钥」。
- [ ] `rock-bot-manager` 部署项目专属 bot 不再抛 `rockBots/projectNotEnabled`；项目目录缺 `.seagull/project.json` 时自动写入（幂等，已有则不动）。
- [ ] `rock-tasks` 派发项目任务不再要求项目 `enabled`，仅要求 `botAuthKey` 可读；全局 bot 执行项目任务不受启用状态影响。
- [ ] `rock-llm-relay` token 校验不再因 `enabled=false` 拒绝，仅以 `botAuthKey` 可用性判定。
- [ ] `rock-project-manager` / `rock-bot-manager` / `rock-tasks` / `rock-llm-relay` 相关单测更新通过；client locale key 无硬编码、`verify-client-ui-i18n` 通过。

## 3. 技术方案（文件级指导）

> development 在独立 session 执行，按此表逐文件改动即可。全部改动落在 **rock 仓库**，不涉及 seagull 云端后端。

### 3.1 `packages/rock/rock-project-manager/src/index.ts`（Host）

| 改动 | 说明 |
|------|------|
| `resolveProjectAuth(projectId)` | 移除 `activation === undefined \|\| !activation.enabled` 的提前返回。改为：`file = readProjectAuthFile(effectiveDir)`，`synced = projectSecrets.get(projectId)`；`key = file?.projectId === projectId ? file.botAuthKey : synced`；`enabled` 仍返回（= `activation?.enabled ?? false`，仅信息态），但 `botAuthKey` **不再因 `enabled=false` 而省略**（只要 file 或 synced 有 key 就返回）。 |
| `buildProjectToken(projectId, botNo)` | 移除 `!auth.enabled` 判断，仅要求 `botAuthKey` 非空 + `botNo` 非空。 |
| 新增 `ensureProjectFile(projectId): void`（非 Remote，host-only） | 幂等：`readProjectAuthFile(dir)` 已返回且 `projectId` 匹配则直接返回；否则用 `projectSecrets.get(projectId)` 的 key 调 `writeProjectFile`。key 缺失则 no-op（`ctx.logger.warn`）。不写 activation（不翻转 `enabled`）。供 `rock-bot-manager` 部署链路调用。 |
| `enableProject` / `disableProject` / `rotateBotAuthKey` | **暂保留**（UI 已下架，避免大范围删除）；`enabled` 标志不再作为鉴权门禁。 |

关键契约：`ensureProjectFile(projectId): void`，幂等、不抛错（缺 key 仅 warn）；`resolveProjectAuth` 返回 `ProjectAuth { projectId, enabled, botAuthKey? }`，`botAuthKey` 与 `enabled` 解耦。

### 3.2 `packages/rock/rock-project-manager/src/types.ts`

- `ProjectAuth.botAuthKey` 注释更新：key 可读即返回（file 优先、synced 兜底），不再受 `enabled` 约束。
- `ProjectActivation.enabled` 注释更新：仅记录是否写有 `.seagull/project.json`（信息态），不再作为鉴权门禁。

### 3.3 `packages/rock/rock-project-manager/src/client/ProjectsSection.tsx`

| 改动 | 说明 |
|------|------|
| 卡片 footer | 删除「启用 / 停用 / 重置密钥」三按钮，改为单一「设置」按钮（`t('settings')`），点击 `openDirEditor(project)` 打开抽屉。 |
| 删除 `act()` 函数与 `pending` state（`enable/disable/rotate`） | 不再调用 `remote.enableProject/disableProject/rotateBotAuthKey`。 |
| 卡片 header Tag | 删除「启用状态」Tag（`status.enabled/disabled`），保留「目录覆盖」Tag（`dir.custom/default`）。 |
| `ProjectsSectionInjected.remote` | 去掉 `enableProject / disableProject / rotateBotAuthKey` 三方法（不再从 UI 调用）。 |

抽屉复用现有 `dirTarget` 的 `Modal`（`css.drawer`），不改抽屉结构，只改入口为「设置」按钮。

### 3.4 `packages/rock/rock-project-manager/src/client/locales.ts`

- 新增：`settings`（zh「设置」/ en「Settings」）、`settings.title`（zh「项目设置」/ en「Project settings」）。
- 删除：`status.enabled`、`status.disabled`、`enable`、`disable`、`rotate`、`toast.enabled`、`toast.disabled`、`toast.rotated`（en/zh 同步删除，保持 `RockProjectManagerKey` 一致）。

### 3.5 `packages/rock/rock-project-manager/src/client/rock-project-manager.module.css`

- 若 `brandButton` 仅被「启用」按钮使用，删除；新增/保留「设置」按钮样式（遵循 `docs/rules/UI.md` 复用 `@deepseek-ai/dsh-client-ui-primitives` 与 `--dsw-*` token）。

### 3.6 `packages/rock/rock-bot-manager/src/index.ts`

| 改动 | 说明 |
|------|------|
| 删除 `projectDeployable` / `requireProjectEnabled` | 不再以「项目启用」拦截部署。 |
| `requireDeployBot` | 删除 `this.requireProjectEnabled(resolved.bot)`；对 `resolved.bot.projectId` 非空者，调用 `this.optionalProjects()?.ensureProjectFile(resolved.bot.projectId)`（在 resolve 成功之后、launch 之前）。 |
| `optionalProjects()` 结构类型 | 增加 `ensureProjectFile(projectId: string): void`。 |
| `rockBots/projectNotEnabled` | 不再抛出（可移除对应 `RemoteErrorDetailsMap` 条目）。 |

### 3.7 `packages/rock/rock-tasks/src/index.ts`

- `requireProjectTokenInputs`：删除 `auth === undefined || !auth.enabled` 分支，仅要求 `auth?.botAuthKey` 非空 + `resolveBotIdentity(botId)?.no` 非空；错误文案改为「project has no bot-auth key」。
- `projectTokenFor`：删除 `!auth.enabled` 判断，仅要求 `botAuthKey` 非空。
- `projectAuthOf` 返回类型注释更新（不再依赖 enabled）。

### 3.8 `packages/rock/rock-llm-relay/src/relay.ts`

- `verifyProjectTokenClaim`：删除 `auth === undefined || !auth.enabled` 分支；改为 `auth === undefined || auth.botAuthKey === undefined || auth.botAuthKey.length === 0` → `invalidProjectToken('project auth key unavailable')`。
- `rejectProjectToken` / `ProjectTokenRejectionCode`：`project_disabled` 不再产出。**推荐移除** `project_disabled` 分支（含 403 映射与文案），消除死代码；同步更新 `rock-llm-relay/src/types.ts`。

### 3.9 测试

| 文件 | 改动 |
|------|------|
| `packages/rock/rock-project-manager/tests/` | 新增 `ensureProjectFile` 用例（缺失写入 / 已有不覆盖 / key 缺失 no-op / 幂等）；更新 `projects.spec.ts` 若涉及 `enabled` 语义。 |
| `packages/rock/rock-bot-manager/tests/bot-deploy-token.spec.ts` | 更新为「不再要求 enabled；部署时调用 ensureProjectFile」。 |
| `packages/rock/rock-tasks/tests/dispatch.spec.ts`、`project-token.spec.ts` | 更新为「不要求 enabled，只要求 botAuthKey」。 |
| `packages/rock/rock-llm-relay/tests/project-token-gate.spec.ts` | 更新为「不因 enabled 拒绝；key 缺失才拒绝」。 |
| client | `filter.client.spec.ts` 无需改；确保 locale key 无硬编码（`verify-client-ui-i18n`）。 |

### 3.10 文档

- `packages/rock/rock-project-manager/README.md`、`rock-bot-manager/README.md`、`rock-tasks/README.md`、`rock-llm-relay/README.md`：同步「启用/停止/重置 UI 下架、鉴权判定改为 key 可用性、部署自动补 `.seagull/project.json`」。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0242_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- `enableProject / disableProject / rotateBotAuthKey` 三个 Remote 方法与 activation 持久化暂保留（UI 已下架），`enabled` 标志退化为「是否写有 project.json」的信息态，不再参与鉴权判定；后续如需重新开放「专属 bot 鉴权」开关，再恢复 UI 并把它接回 relay 门禁即可。
- 「关闭专属 bot 鉴权 → 只能由 rock 委派」的语义，本版通过「删除 `.seagull/project.json` 使 bot 无法自签名」达成；rock 委派用云端同步 key（`projectSecrets`）签名，不受文件缺失影响。
