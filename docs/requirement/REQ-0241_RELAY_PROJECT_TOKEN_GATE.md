# Requirement: REQ-0241_RELAY_PROJECT_TOKEN_GATE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0241 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-a707147b-6dc9-453b-ba53-87ea8833b1d3 |
| 关联 Commit | `cb50d366` docs(plan): PLAN-0301 项目专属 bot 权限（工作目录 token 门禁）；`ec9d431f96` feat(rock): relay 项目 token 门禁与 A 场景派发校验注入 |
| 状态 | done |
| 创建日期 | 2026-12-16 |
| 最后更新 | 2026-12-16 |

## 2. 需求描述

### 2.1 背景

loopback relay（`rock-llm-relay`）是外部执行器 LLM 请求的必经点，具备「检测上下文 token + sessionId 归并」能力。在 relay 加项目 token 门禁：项目 bot 无有效 token 不放行，从而拒绝场景 C，放行 A/B。A 场景还需在派发时校验 bot 归属并注入 token。

### 2.2 目标

- relay 对项目 bot 强制校验 token；全局 bot token 可选。
- 无身份 skill 的项目 bot 请求立即拒绝；有身份 skill 的给有限宽限以生成 token。
- 同一会话 `(sessionId, agentBotId)` 校验成功一次后缓存，不重复验。
- A 场景派发前校验 bot 归属，项目任务注入 token。

### 2.3 验收条件

- [x] 项目 bot：无 token 且无身份 skill → 立即 401/403（`project_token_required`）。
- [x] 项目 bot：有身份 skill 且前 N 次请求内出现有效 token → 放行并缓存；超限仍无 → 拒绝。
- [x] 有效 token 校验：project 存在且启用、key 匹配、HMAC 正确、token.bot == 路由 bot、时间戳在 TTL 内。
- [x] 全局 bot 无 token 也放行；带 token 则校验并声明项目。
- [x] `rock-tasks.runTask` 对「其他项目专属 bot」拒绝；项目任务生成 token 追加到派发 prompt。

## 3. 技术方案摘要

详见 plan §5.4 与 §5.1 常量。要点：

- 在 `relay.handle()` 中 `forward()` 之前插入校验：解析 body 消息文本（chat-completions `messages[].content`、anthropic `system`/`messages`、responses `input[]` 的文本/工具结果），扫描前 10 条找标记。
- 缓存 key：`rockSessionId ?? toolSessionId ?? fingerprintSessionId` + `agentBotId`；缓存结构含 `{ validated, projectId, pendingRequests }`。
- 拒绝走协议兼容错误体（OpenAI/Anthropic 风格），并记一条带 `error` 的转发日志。
- `resolveBotScope` 从 `seagull-identity` 的 claims 取 `projectId`/`no`；`resolveProjectAuth` 从项目 activation store 取 `botAuthKey`/`enabled`。
- A 场景：`rock-tasks` 校验 `bot.projectId === task.projectId || bot 全局`；项目任务用项目 key 生成 token 追加到 `taskPrompt`。

### 影响范围

- **Rock**：`rock-llm-relay`（relay.ts / index.ts / types.ts）、`rock-tasks/src/index.ts`、`seagull-identity/src/types.ts`（确认透出 projectId/no）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0241_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- relay 重启后缓存丢失：本版依赖「早轮消息仍含 token + TTL 内」可重验；如需跨重启稳绑定，后续加 session 绑定持久化。
- thin-relay 自身走 `cloud-llm-adapter`，按决策不接入本门禁（只校验 loopback relay）。
