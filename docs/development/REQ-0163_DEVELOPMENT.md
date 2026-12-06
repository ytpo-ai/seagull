# Development: REQ-0163_AGENT_DESCRIPTION_REMOVAL

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0163_DEVELOPMENT |
| 关联 Requirement | [REQ-0163_AGENT_DESCRIPTION_REMOVAL](../requirement/REQ-0163_AGENT_DESCRIPTION_REMOVAL.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [AGENT_DESCRIPTION_REMOVAL_PLAN](../plan/AGENT_DESCRIPTION_REMOVAL_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-a0af4da9-c17a-4630-8870-999f559f37a8 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

删除 `Agent.description` 字段（schema / 类型 / 表单 / 展示 / 搜索 / 创建默认值 / 种子），并把身份注入统一为「`systemPrompt` 优先 + 角色描述兜底」。

- 身份注入不再依赖无标准的 `description`：connector 路径（`connector-session` / `llm-proxy` / `internal.connector`）直接注入 `agent.systemPrompt`（空时回退 `我是 {name}，角色 {roleCode}。`）；原生路径 `systemPrompt` 本就作为独立 system message 注入，identity memo / 内核去掉「描述」行。
- `systemPrompt` 为空时，后端 `createAgent` 与前端角色切换联动自动填入 `我是 {name}，角色 {roleName}（{roleCode}）。{role.description}`（角色名/描述来自 `seed/role.ts` 标准化角色数据）。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/schemas/agent.schema.ts` | 删除 `description` 字段 |
| `src/shared/types.ts` | `Agent` 接口删除 `description` |
| `apps/agents/src/modules/agents/agent.service.ts` | 删除创建默认值/搜索正则；新增 `buildDefaultIdentitySystemPrompt`；删除 `renderAgentPrompt` 与 `AGENT_PROMPTS` import |
| `apps/agents/src/modules/connectors/connector-session.service.ts` | `renderIdentity` 改用 `systemPrompt` |
| `apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | `renderIdentityBlock` 改用 `systemPrompt` |
| `apps/agents/src/modules/connectors/internal/internal.connector.ts` | identity 改用 `systemPrompt` |
| `apps/agents/src/modules/memos/identity-aggregation.service.ts` | 删除身份 memo「描述」行与 `AgentBasicInfo.description` |
| `apps/agents/src/modules/agents/context/identity-kernel.renderer.ts` | 删除「描述」抽取 |
| `apps/agents/src/modules/agents/agent-role.service.ts` | MCP profile `description` 兜底改为 `profile.description` |
| `src/modules/employees/employee.service.ts` | 专属助理创建删除 `description` 写入 |
| `scripts/seed/seed-runner.ts` | 删除 `MODEL_MANAGEMENT_AGENT_DESCRIPTION` 种子 |
| `apps/agents/src/modules/agents/model-management-agent.constants.ts` | 删除 `MODEL_MANAGEMENT_AGENT_DESCRIPTION` |
| `apps/agents/src/modules/prompt-registry/agent-prompt-catalog.ts` | 删除 `createAgentDefaultSystemPrompt` |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `src/types/index.ts` | `Agent` 接口删除 `description` |
| `src/components/agents/AgentCard.tsx` | 删除卡片描述行 |
| `src/pages/AgentDetail.tsx` | 删除详情页副标题 |
| `src/components/agent-detail/BasicInfoTab.tsx` | 删除「描述」展示项 |
| `src/components/agents/CreateAgentModal.tsx` | 删除描述输入 + 传 `agentName` 给联动 |
| `src/components/agents/EditAgentModal.tsx` | 删除描述输入/比对/提交 + 传 `agentName` |
| `src/components/agents/AgentListHeader.tsx` | 搜索提示去掉「描述」 |
| `src/components/agents/utils.ts` | 新增 `buildDefaultIdentityPrompt` |
| `src/components/agents/types.ts` | `AgentFormSyncInput` 增加 `agentName` |
| `src/components/agents/hooks/useAgentFormSync.ts` | 默认 systemPrompt 改用身份模板 |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `agents.description` | 下线；新增迁移脚本 `scripts/migrate/remove-agent-description.ts`（支持 `--dry-run`）清理存量 |

## 4. 验证结果

- [x] 单元测试通过（6 个相关套件 45 用例：identity-aggregation / internal.connector / connector-session / llm-proxy / agent.service / identity-context.builder）
- [x] Lint / TypeCheck 通过（后端 eslint exit 0；`build:legacy`/`build:agents` exit 0；前端 `tsc --noEmit` 无错误）
- [x] 功能验证通过（身份注入、MCP profile、搜索、创建默认值路径均覆盖）
- 验证说明：连接器 / 身份聚合等 spec 的 agent fixture 已同步移除 `description` 字段。

## 5. 踩坑记录

- `pnpm run build:*` 触发预装检查时报 `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`，需加 `CI=true` 跳过交互确认。
- `agent.service.spec.ts` 既有构造器调用传了 6 个实参（实际 5 参）且参数顺序错位，ts-jest 编译失败；本次顺带修正为 5 参与正确顺序。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
