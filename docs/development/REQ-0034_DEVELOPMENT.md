# 开发记录：REQ-0034_ASSISTANT_PRESET_SKILL

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0034_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

收尾 D-035 专属助理入职引导链路（REQ-011）：入职 skill 落 Seagull 并绑定助理、LLM Proxy 按「connector key + URL agent id」注入 skill、`rock-tool-inventory` 提供安装动作、加 key 后及已有 key（onboarding 未完成）自动打开专属助理会话、assistant preset 补齐 shell/ask-user 工具。

## 2. 关键设计决策

- **身份解析否决 per-bot `sk-agent-` key**：改走 connector key（员工级）鉴权 + URL `/v1/bots/{agentBotId}` 定位 agent + 服务端 ownership 校验，复用 Rock 本地已存的 connector key，避免给每个 bot 生成/分发 key。
- **入职 skill 常驻注入**：LLM Proxy 对 `human-exclusive-assistant` 角色 agent 按稳定 slug `rock-onboarding` 常驻注入，同时支持 `Agent.skills` 绑定注入。
- **安装命令不硬编码**：skill 正文预设 codex/pi 官方文档 URL，agent 按文档安装。

## 3. 代码改动点

### Seagull 后端（`app/backend/`）

| 文件 | 改动 |
|---|---|
| `docs/skill/rock-onboarding.md` | 新增入职 skill（检测 codex/pi → 官方文档安装） |
| `apps/agents/.../connectors/llm-proxy.service.ts` | 新增 `resolvePipelineByBotId`（ownership + agent 定位）+ `completeForBot`/`streamForBot` + `renderSkillBlock`（skill 注入，`SKILL_CONTENT_MAX_INJECT_LENGTH` 截断） |
| `apps/agents/.../connectors/llm-proxy.controller.ts` | 新增 `POST /v1/bots/:agentBotId/chat/completions`（connector key 鉴权 → employeeId） |
| `apps/agents/.../connectors/connectors.module.ts` | 注册 `Skill` model |
| `apps/agents/.../connectors/seat-claim.service.ts` | 注入 `InternalApiClient` + `getOnboarding` |
| `apps/agents/.../connectors/seat-claim.controller.ts` | `GET /v1/connectors/claims` 返回 `onboarding` |
| `apps/agents/.../tools/internal-api-client.service.ts` | 新增 `getEmployeeOnboarding`（agents→root 反向读 `employee_onboarding`） |

### Rock（`workspace/rock/`）

| 文件 | 改动 |
|---|---|
| `packages/rock/rock-onboarding/src/index.ts` | Remote `getOnboardingStatus()` |
| `packages/rock/rock-onboarding/src/client/index.ts` | 注入 `uiWorkspace`；已有 key + onboarding `pending`/`in-progress` 自动打开助理会话；`onConnected` |
| `packages/rock/rock-onboarding/src/client/AddKeyDialog.tsx` | `addKey` 成功后 `onConnected()` |
| `packages/rock/rock-onboarding/package.json` | 依赖 `dsh-client-ui-workspace` |
| `packages/rock/rock-tool-inventory/src/{types,index}.ts` | `ToolDescriptor`/`ToolStatus` 增加 `installDocUrl` |
| `packages/rock/rock-tool-inventory/src/client/{locales,ToolInventorySection}.tsx` | 未安装行「安装文档」链接 |
| `packages/rock/seagull-identity/src/service.ts` | 同步并暴露 `onboardingStatus` |
| `packages/rock/cloud-llm-adapter/src/{adapter,index}.ts` | provider `relay` 模式：connector key 鉴权 + `/v1/bots/{agentId}` URL（`agentId` 优先，回退 `sessionId`） |
| `packages/bundle/rock-app/cordis.patch.yml` | `seagull-cloud` 改 `relay: true`；assistant preset 补 `tool-bash` + `tool-ask-user` |
| `packages/bundle/rock-app/package.json` | 依赖 `dsh-tool-bash`/`dsh-tool-ask-user` |

### 显式 agentBotId 桥接（核心机制，本轮新增）

| 文件 | 改动 |
|---|---|
| `packages/llm/llm/src/types.ts` | `GenerateOptions` 新增 `agentId?` |
| `packages/core/agent/src/runtime-types.ts` | `AgentOptions` 新增 `agentId?` |
| `packages/core/agent-loop/src/agent.ts` | 把 `this.options.agentId` 盖章进每次模型请求 |
| `packages/rock/rock-tasks/src/index.ts` | `launchSession` 显式 `agentId: botId` |
| `packages/api/session-controller/src/agent.ts` | `agentOptions(presetId)`：`assistant` preset 会话路由 `seagull-cloud` + `agentId = 专属助理 agentBotId`（方案 A） |

## 4. 验证

- Seagull：`tsc --noEmit` 0 错误、`eslint`（改动文件）0 错误；`seat-claim`（14）、`llm-proxy`（8）、`connector-client`（4）单测通过。
- Rock：host/client compiler 通过；session-controller + agent-loop + agent + agent-default-model 1746 单测通过；`rock-onboarding`/`rock-tool-inventory`/`seagull-identity`/`cloud-llm-adapter`/`rock-tasks` 16+11 单测通过。

## 5. 待办 / 限制

- **Windows 工具**：assistant preset 仅挂 `tool-bash`，Windows 环境需补 `tool-pwsh`。
- **skill 同步**：`docs/skill/*.md` 需经 `POST /skills/docs/sync` 入库，属运维动作（无启动自动同步）。
- **onboarding 状态流转**：`done`/`skipped` 的推进入口（助理完成引导后回调）未在本需求实现。
- **layering 说明**：`session-controller`（DSH API 层）内置了 Rock 专属的 `assistant`/`seagull-cloud` 常量，属方案 A 的取舍；后续可下沉为 Rock 提供「preset → agentOptions」服务以解耦。
