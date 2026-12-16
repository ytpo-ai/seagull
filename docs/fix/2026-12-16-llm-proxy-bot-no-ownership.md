# Fix 记录：llm-proxy bot 端点用工号 no 请求恒 403（does not own bot）

## 1. 基本信息

- 标题：llm-proxy bot 端点用工号 no 请求恒 403（`does not own bot`）
- 日期：2026-12-16
- 负责人：lead（B0005 产品技术Leader）
- 关联 Requirement：无（回归自 [REQ-0211 执行器稳定键用工号](../plan/AGENT_BOT_IDENTITY_STABILIZATION_PLAN.md) / [REQ-0214 项目 slug 与执行器 no 键](../requirement/REQ-0214_PROJECT_SLUG_AND_EXECUTOR_NO_KEYS.md)）
- 所属 Feature：[CONNECTOR](../feature/CONNECTOR.md) + [AGENT_BOT](../feature/AGENT_BOT.md)
- 所属项目：Seagull
- 内部编号：2026-12-16-llm-proxy-bot-no-ownership（文件名即标识）
- Agent Name：dsh
- Agent Session：session-5e45f983-1297-48e3-9410-324469437c0f
- 关联 Commit：`0adc4781 fix(backend): llm-proxy bot 端点同时接受工号 no 与内部 id`
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：通过 bot（B0005「产品技术Leader」）发起请求频繁报错 `{"type":"error","error":{"message":"Employee '7ff3ca5d-1a63-43a3-9855-ee2c0ebe4122' does not own bot 'B0005'","type":"proxy_error"}}`，走 `https://seagullbot.cn/` 部署的 seagull。
- 触发条件：执行器（codex/dsh/opencode）以工号 no（如 `B0005`）作为 `/v1/bots/{id}` 路径发起 LLM 请求（Anthropic/Responses 流式）。
- 影响范围：所有走 Rock 中继、URL 带工号 no 的 bot 请求（`chat/completions` / `responses` / `messages` + `skills` + `deploy-skills` + `mcp-key`）。
- 严重程度：高

## 3. 根因分析

- 直接原因：云端 `llm-proxy` ownership 校验 `seatClaimService.listEmployeeBotIds(employeeId).includes(agentBotId)` 只认内部 `agentBotId`（UUID），而请求 URL 传的是工号 `no`（`B0005`），`includes` 恒 false → 403。
- 深层原因：REQ-0211/0214 把执行器 base_url 路径从 `/v1/bots/{agentBotId}` 改为 `/v1/bots/{no}`，本意是「relay 内部解析 `no → agentBotId`」；但 `rock-llm-relay` 找不到匹配时会 fallback 回原值（`ref?.agentBotId ?? routeKey`），`no` 原样泄漏到云端，云端又未做 `no → id` 兜底。
- 相关模块/文件：`connectors/llm-proxy/llm-proxy.service.ts`、`connectors/seat-claim/seat-claim.service.ts`、`mcp/mcp-key.service.ts`；Rock 侧 `rock-bot-manager/src/proxy.ts`（用 no 拼 baseUrl）、`rock-llm-relay/src/index.ts`（fallback 泄漏）。

## 4. 修复动作

- 修复方案：云端兜底——bot 端点统一把标识（`id`/`_id`/`no`）解析到规范 id 后再做 ownership 校验，不依赖 relay 是否解析成功。
- 代码改动点：
  - `seat-claim.service.ts`：新增 `resolveAgentIdByIdentifier(identifier)`，按 `id`/`_id`/`no` 解析 agent → 返回规范公开 id（`id` 字段，缺省 Mongo `_id`），无匹配返回 null。
  - `llm-proxy.service.ts`：新增私有 `resolveOwnedAgent(employeeId, agentBotId)`，替换 4 处 ownership 校验（`resolvePipelineByBotId` / `resolvePassthroughPipelineByBotId` / `getSkillForBot` / `listDeploySkillsForBot`）。
  - `mcp-key.service.ts`：`issueKey` 先解析 `no → id` 再校验，并用规范 id 取/签 bot key。
- 兼容性处理：传入内部 id（UUID）行为不变；新增对工号 `no` 的解析，向后兼容。

## 5. 验证结果

- 验证步骤：`jest` 运行 `seat-claim.service.spec.ts`、`llm-proxy.service.spec.ts`、`mcp-key.service.spec.ts` 三份 spec。
- 验证结论：通过（3 套件 48 用例全通过，含新增「工号 no 解析到规范 id 后通过 ownership」用例）。
- 测试与检查：`node node_modules/jest/bin/jest.js <三份 spec>` 全绿；ts-jest 编译期类型检查通过。

## 6. 风险与后续

- 已知风险：Rock 侧 relay 的 `no → agentBotId` 解析仍可能 fallback 泄漏（本次未改，按用户选择仅做云端兜底）；云端已兜底、403 已消除，但 relay 侧仍建议后续收紧。
- 后续优化：收紧 `rock-llm-relay` 找不到 `no` 匹配时的 fallback（应返回 404 `unknown bot`，而非原样把 `no` 转发到云端）。
- 是否需要补充功能文档/API文档：否（对外契约 `/v1/bots/{id}` 已同时接受 id 与 no，属兼容性增强，可在 CONNECTOR 文档顺带更新）。
