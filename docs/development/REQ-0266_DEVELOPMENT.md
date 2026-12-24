# Development: REQ-0266_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0266_DEVELOPMENT |
| 关联 Requirement | [REQ-0266](../requirement/REQ-0266_ROCK_ASSISTANT_MCP_CARD.md) |
| 所属 Feature | [WORK_QUEUE](../feature/WORK_QUEUE.md) |
| 所属 Plan | [ROCK_ASSISTANT_MCP_CHANNEL_PLAN](../plan/ROCK_ASSISTANT_MCP_CHANNEL_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-13d9ede3-aca5-4388-a81c-1e6ca8a649be |
| 开发日期 | 2026-12-24 |
| 状态 | 已完成 |

## 2. 实现摘要

专属助理 MCP 通道 + 卡片开关：`cloud-llm-adapter` 持有 MCP 挂载与 `mcpEnabled` 状态，`rock-tasks` 持有 `autoAssignEnabled` 与编排门控，`rock-bot-manager` 卡片聚合两个服务。

## 3. 代码改动点

### 后端（Rock host）

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/cloud-llm-adapter/src/assistant-mcp.ts`（新增） | `buildAssistantMcpConfig` + `mountAssistantMcp` |
| `packages/rock/cloud-llm-adapter/src/index.ts` | `RockLlmAdapterService` 增 `mcpEnabled` 状态 + `isMcpEnabled/setMcpEnabled/restoreMcpEnabled/mountAssistantMcp`，持久化 `.rock/assistant-mcp.json` |
| `packages/rock/rock-tasks/src/index.ts` | 收敛为 `autoAssignEnabled`；`launchOrchestration` 改调 `rockLlmAdapter.mountAssistantMcp`；`setAutoAssignEnabled` 校验 `isMcpEnabled` |
| `packages/rock/rock-bot-manager/src/index.ts` + `types.ts` | 卡片聚合 `rockLlmAdapter` + `rockTasks`；`AssistantControlState` 下沉共享；新增 RemoteError 码 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-bot-manager/src/client/BotDetailDrawer.tsx` | 专属助理渲染「启动 MCP 工具」「自动化开关」两个 Switch |
| `packages/rock/rock-bot-manager/src/client/RockBotManagerSection.tsx` | 状态加载 + 开关处理 + 传参 |
| `packages/rock/rock-bot-manager/src/client/locales.ts` + `.module.css` | 文案 + 样式 |

## 4. 验证结果

- [x] 单元测试通过（cloud-llm-adapter + rock-tasks + rock-bot-manager 194/194）
- [x] TypeCheck 通过（5 gates）
- [x] verify-client-ui-i18n 无新增硬编码
- 验证说明：覆盖 `setAutoAssignEnabled` 前置校验、`mountAssistantMcp` 门控、卡片开关禁用态等。

## 5. 踩坑记录

- 专属助理 MCP 客户端需运行时解析 `assistantId`/`baseUrl`/`connectorKey`，故放在已持有解析闭包的 `cloud-llm-adapter`，而非静态写死 URL 的 profile 层。
- 跨包共享 `AssistantControlState` 类型，下沉到 `rock-bot-manager/types`（rock-tasks 已依赖 rock-bot-manager，避免反向依赖）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
