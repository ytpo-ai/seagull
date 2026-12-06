# 开发记录：REQ-0083_BOT_CARD_MODEL_PROJECT

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0083_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

统一 bot 卡片补「模型 + 所属项目」：Seagull `seat-claim` 下发 `agent.model`/`agent.projectId`，Rock `seagull-identity` 透传，`rock-bot-manager` 投影到 `BotRow` 并渲染到卡片。

## 2. 代码改动点

### Seagull 仓库（`app/backend/`）

| 文件 | 改动 |
|---|---|
| `apps/agents/src/modules/connectors/seat-claim/seat-claim.service.ts` | `SeatClaimInfo`/`AssistantInfo` 增加 `model`/`projectId`；`enrichList`/`listAssistants` 透传；新增 `toModelInfo`/`nonEmpty` 助手 |
| `apps/agents/src/modules/connectors/seat-claim/seat-claim.service.spec.ts` | 新增 model/projectId 两用例 |

### Rock 仓库（`packages/rock/`）

| 文件 | 改动 |
|---|---|
| `seagull-identity/src/types.ts` | `SeatClaim`/`AssistantRef` 增加 `model`/`projectId` |
| `rock-bot-manager/src/types.ts` | `BotRow` 增加 `projectId`/`projectName`；新增 `BotModelInfo` |
| `rock-bot-manager/src/unify.ts` | `CloudBotRef`/`UnifiedBotsInput` 扩展；`cloudRow` 投影 `llm`/`projectId`/`projectName`；新增 `toBotLlm` |
| `rock-bot-manager/src/index.ts` | `listBotsUnified` 透传 model/projectId + `projectNameOf`；新增 `optionalWorkspace` |
| `rock-bot-manager/src/client/RockBotManagerSection.tsx` | 卡片渲染「所属项目」（`projectLabel`，无 → 全局） |
| `rock-bot-manager/src/client/locales.ts` | 新增 `project.*` 文案 |
| `rock-bot-manager/tests/unify.spec.ts` | 新增模型/项目投影用例 |

## 3. 验证

- Seagull `seat-claim.service.spec.ts` 17/17；`tsc -p apps/agents/tsconfig.app.json` 0 错误。
- Rock `vitest` 19/19；`pnpm run typecheck` 涉及包（host/client/host aggregate）PASS。

## 4. 待办 / 限制

- 项目名解析依赖 `ctx.rockWorkspace.listProjects()` 已同步；未同步时回退显示 `projectId`。
