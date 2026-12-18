# Development: REQ-0247_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0247_DEVELOPMENT |
| 关联 Requirement | [REQ-0247](../requirement/REQ-0247_EXPLICIT_TOKEN_REGISTER_SESSION_INFO.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Rock + Seagull |
| Agent Name | dsh |
| Agent Session | session-e34ea732-ae16-4dde-821f-4e12cd279c61 |
| 开发日期 | 2026-12-18 |
| 状态 | 已完成 |

## 2. 实现摘要

REQ-0247 把 PLAN-0303 的「LLM 消息流扫 marker 隐式登记」升级为「显式 MCP 注册 + token 会话 id 绑定 + relay-session-info 索引」：

- token（`seagull-bot-token`）新增 `--session-id`（缺省空），marker 增 `agentSessionId` 字段，HMAC 负载由 `<projectId>|<botNo>|<ts>` 改为 `<projectId>|<botNo>|<sessionId>|<ts>`（v1 内改，不升版本）。
- relay 拦截 MCP 注册工具 `seagull_register_bot_session`（在 `tools/list` 注入、`tools/call` 验签），验签后写 `relay-session-auth.json`（auth 表去掉 `isProjectAuthValidated`）；其它 `tools/call` 仍查 auth 表放行/403。
- relay LLM 路径：首次扫到 marker 验签后写 `relay-session-info.json`（`rock-session-id` 键，含 `isProjectAuthValidated` + `sessionId=agentSessionId`）；后续同 `rockSessionId` 直接查 info 表放行 + 补 `x-session-id`，不再扫 message。
- relay 转发忽略入站 `x-session-id`，用 `info.sessionId` 覆写；info 未命中时兜底 `body.sessionId`。
- 身份 skill 文案：生成 token 带 `--session-id`（`agent-session-recording` 取）、注册走 `seagull_register_bot_session`、调用工具带 `botSessionAuth`。

## 3. 代码改动点

### Rock

| 文件 | 改动说明 |
|------|----------|
| `packages/rock/rock-llm-relay/src/types.ts` | `ProjectTokenClaim` 增 `sessionId`；`SessionAuthEntry` 去 `isProjectAuthValidated`；新增 `SessionInfoEntry`（含 `isProjectAuthValidated`）；`SessionBinding` 增 `sessionId` |
| `packages/rock/rock-llm-relay/src/store.ts` | 新增第三张持久化 Map `sessionInfo`（`rock-session-id` → 会话信息），`load/persist` 覆盖 `relay-session-info.json`，TTL/FIFO 与 auth 表一致 |
| `packages/rock/rock-llm-relay/src/relay.ts` | marker 正则/解析加 `agentSessionId`；`verifyProjectTokenClaim` 负载含 `<sessionId>`；`/mcp` 拦截注册工具（`tools/list` 注入 + `tools/call` 验签写 auth 表）；LLM 门禁改「先查 info 表、未命中扫 marker 写 info」；`sessionHeaders` 忽略入站 `x-session-id`、用 `info.sessionId` 覆写 |
| `packages/rock/rock-llm-relay/src/index.ts` | store 路径解析新增 `relay-session-info.json` |

### Seagull

| 文件 | 改动说明 |
|------|----------|
| `tools/seagull-bot-token/main.go` | `buildMarker` 增 `agentSessionId` 字段 + 负载含 `<sessionId>`；新增 `--session-id`（空默认）+ 合法性校验 |
| `tools/seagull-bot-token/main_test.go` | 覆盖新负载 + `--session-id` 绑定 + 非法 session-id 拒绝 |
| `tools/seagull-bot-token/README.md` | 更新用法、marker 格式与签名负载 |
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.ts` | 身份 skill 文案：生成 token 带 `--session-id`、注册走 `seagull_register_bot_session`、调用工具带 `botSessionAuth` |
| `app/backend/apps/agents/src/modules/skills/bot-identity.util.spec.ts` | 更新断言（标题 + `--session-id` + `agent-session-recording` + `seagull_register_bot_session`） |

## 4. 验证结果

- [x] 单元测试通过：rock-llm-relay vitest 57 passed；seagull-bot-token `go test ./...` 通过；bot-identity.util.spec 9 passed
- [x] TypeScript 类型检查通过：rock `pnpm run typecheck` 5 gates 通过
- [x] 功能验证：MCP 注册工具验签写 auth 表、`tools/list` 注入、`tools/call` 查 auth 表放行/403；LLM 首扫写 info、二次免扫 + 补 `x-session-id`、忽略入站 `x-session-id`

## 5. 踩坑记录

- `RelayStore.load()` 启动时会清空三张 Map 再从文件加载：测试预置 info 条目须在 `server.start()` 之后注册，否则被清空。
- marker 正则新增 `agentSessionId` 分组后，`ts`/`sig` 的捕获组下标后移（`ts`→group 4、`sig`→group 5），解析处需同步。
- auth 表 `sessionId` 语义由「rock/tool session id」改为「agentSessionId」，`parseSessionAuthEntry` 原先对空 sessionId 的 `length === 0` 拒绝需放宽（token 不带 `--session-id` 时为空）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 7. 关联 Commit

| 仓库 | Commit |
|------|--------|
| Rock | `27519cb39d` feat(rock-llm-relay): REQ-0247 显式 MCP 注册 + token 会话 id 绑定 + session-info 索引 |
| Seagull | `7d1d24b3` feat(bot-token): REQ-0247 token 会话 id 绑定 + 身份 skill 注册文案 |
