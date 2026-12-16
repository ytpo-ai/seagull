# Development: REQ-0242_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0242_DEVELOPMENT |
| 关联 Requirement | [REQ-0242](../requirement/REQ-0242_PROJECT_CARD_SETTINGS_DRAWER.md) |
| 关联 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-8ff136008193 |
| 状态 | done |
| 创建日期 | 2026-12-17 |

## 2. 实现摘要

Rock「项目管理」面板项目卡片操作收敛为一个「设置」按钮（抽屉仅保留目录设置），下架「启用 / 停止 / 重置密钥」；鉴权判定从「`enabled` 标志」改为「`botAuthKey` 可用性」，部署专属 bot 不再要求项目启用（缺 `.seagull/project.json` 自动补写）。

- 卡片 footer 单一「设置」按钮，移除启用/停用/重置密钥按钮与「启用状态」Tag；`ProjectsSectionInjected.remote` 去掉三个 Remote。
- `rock-project-manager` 新增 host-only `ensureProjectFile(projectId)`（幂等补写 `.seagull/project.json`）；`resolveProjectAuth` / `buildProjectToken` 解耦 `enabled`。
- `rock-bot-manager` 删除 `projectDeployable` / `requireProjectEnabled`，部署（单 bot + 批量）改调 `ensureProjectFile`。
- `rock-tasks` 派发校验 / `rock-llm-relay` 门禁去 `enabled` 判断，仅要求 `botAuthKey` 可读；移除 `project_disabled` 死分支；错误码 `rockTasks/projectNotEnabled` → `rockTasks/projectKeyUnavailable`。

## 3. 文件改动

| 文件 | 改动 |
|------|------|
| `packages/rock/rock-project-manager/src/index.ts` | `resolveProjectAuth`/`buildProjectToken` 解耦 `enabled`；新增 `ensureProjectFile` |
| `packages/rock/rock-project-manager/src/types.ts` | `ProjectAuth`/`ProjectActivation` 注释更新（enabled 退化为信息态） |
| `packages/rock/rock-project-manager/src/client/ProjectsSection.tsx` | 卡片单一「设置」按钮；删启用/停用/重置按钮与启用状态 Tag |
| `packages/rock/rock-project-manager/src/client/locales.ts` | 增 `settings`；删启用/停用/重置/status/toast 相关 key 与 `dir.set` |
| `packages/rock/rock-project-manager/src/client/rock-project-manager.module.css` | 删 `brandButton` 样式 |
| `packages/rock/rock-project-manager/tests/controller.spec.ts`（新增） | `ensureProjectFile` 四用例（写入/幂等/跨项目重写/无 key no-op） |
| `packages/rock/rock-bot-manager/src/index.ts` | 删 `projectDeployable`/`requireProjectEnabled`；部署调 `ensureProjectFile`；`optionalProjects` 加类型 |
| `packages/rock/rock-bot-manager/src/types.ts` | 删 `rockBots/projectNotEnabled` 错误码 |
| `packages/rock/rock-bot-manager/tests/bot-deploy-token.spec.ts` | 更新为「部署不再因未启用拒绝，且调 ensureProjectFile」；`testBot` 加 `void` |
| `packages/rock/rock-tasks/src/index.ts` | `requireProjectTokenInputs`/`projectTokenFor` 去 `enabled` 判断 |
| `packages/rock/rock-tasks/src/types.ts` | 错误码 `projectNotEnabled` → `projectKeyUnavailable` |
| `packages/rock/rock-tasks/tests/dispatch.spec.ts` | 更新「无 key 拒绝」用例 |
| `packages/rock/rock-llm-relay/src/relay.ts` | `verifyProjectTokenClaim` 去 `enabled`；`rejectProjectToken` 去 `project_disabled` |
| `packages/rock/rock-llm-relay/src/types.ts` | 删 `project_disabled`；`ProjectAuth` 注释更新 |
| `packages/rock/rock-llm-relay/tests/project-token-gate.spec.ts` | 「disabled project」用例改为「missing key」 |
| 各包 `README.md`（project-manager / bot-manager / tasks / llm-relay） | 同步语义 |

## 4. 验收

- [x] 受影响包单测通过（rock-project-manager / rock-bot-manager / rock-tasks / rock-llm-relay 共 62 用例，含新增 `ensureProjectFile` 4 用例）。
- [x] `pnpm run typecheck` 通过（host + client 全绿）。
- [x] 受影响文件 oxlint 0 error / 0 warning。
- [x] 卡片仅「设置」入口；部署不再抛 `rockBots/projectNotEnabled`；relay 不因 `enabled` 拒绝。

## 5. Commit 记录

| Commit | 说明 |
|--------|------|
| `6b287a07cb` | feat(rock): 项目卡片设置抽屉收敛 + 下架启用/停止/重置 + 部署默认可用 |
