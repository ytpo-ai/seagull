# Development: REQ-0245_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0245_DEVELOPMENT |
| 关联 Requirement | [REQ-0245](../requirement/REQ-0245_RELAY_MCP_TOKEN_GATE.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Rock + Seagull |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-01085456-755a-47a4-9ba0-76ebd2759d8e |
| 开发日期 | 2026-12-18 |
| 状态 | 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `6ff2a5a55d` | feat(rock-llm-relay): PLAN-0303 MCP token 门禁 + 登记表落盘 |
| `8851fec7ff` | feat(rock): PLAN-0303 专属 bot 无 key 停会话 + MCP 清单走 relay |
| `6f14db4e` | feat(config): PLAN-0303 MCP 部署走 relay + seagull-bot-token 默认 key |

## 3. 实现摘要

Rock 侧闭环 MCP token 门禁：relay 新增 `/mcp` 路由，`tools/call` 按 `arguments.botSessionAuth` 查登记表放行/拒、原样透传到 seagull `/api/v1/mcp`；LLM 路径验签通过后把 token 登记进 `relay-session-auth.json`。新增 `store.ts` 持久化 `relay-sessions.json`（fingerprint → DerivedSession[]）与 `relay-session-auth.json`（token → 会话），原子写 + TTL（24h）/FIFO 淘汰，解决 relay 重启后派生 id 与登记表丢失。全局 bot token 用默认 key（`sk-proj-`+64 个 0）+ `projectId=''` 验签；`seagull-bot-token` 读不到 `project.json` 时不再非 0 退出，改为签默认 key 的全局 token。`rock-tasks` 专属 bot 无 project auth key → 不拉起 session；`rock-bot-manager#resolveMcpChecklist` 返回 relay `/v1/bots/{no}/mcp` + relay key。

## 4. 代码改动点

### Rock

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-llm-relay/src/store.ts` | 新增：持久化 `derivedSessions` + `botSessionAuth` 登记表（load/persist 原子写 + TTL/FIFO） |
| `rock/packages/rock/rock-llm-relay/src/relay.ts` | `/mcp` 路由分支；LLM 验签通过登记 token；`verifyProjectTokenClaim` 全局 bot 默认 key 验签；marker 捕获 raw + 允许空 projectId |
| `rock/packages/rock/rock-llm-relay/src/index.ts` | 注入 store（lazy 路径解析 `relay-sessions.json` / `relay-session-auth.json`）|
| `rock/packages/rock/rock-llm-relay/src/types.ts` | `DerivedSession` / `SessionAuthEntry` 类型 + `store` / `onPersistError` 选项 + `ProjectTokenClaim.raw` |
| `rock/packages/rock/rock-tasks/src/index.ts` | 新增 `requireBotProjectAuth`：专属 bot 无 key 不启动会话 |
| `rock/packages/rock/rock-bot-manager/src/index.ts` | `resolveMcpChecklist` 改为返回 relay `/v1/bots/{no}/mcp` + relay key |

### Seagull

| 文件 | 改动说明 |
|------|----------|
| `tools/seagull-bot-token/main.go` | 无 `project.json` 时用默认 key + `projectId=''` 签全局 token（不再非 0 退出） |
| `tools/seagull-bot-token/main_test.go` | 新增全局 bot 回退 / 默认 key 签名测试 |
| `app/data/seed/skills/rock-config-{dsh,codex,opencode}.md` | `mcpApiKey` 改 relay key 描述 + 补 `botSessionAuth` 说明 |

## 5. 验证结果

- [x] 单元测试通过（rock-llm-relay 49 passed，含 store.spec 4 + mcp-gate.spec 6；seagull-bot-token go test 通过）
- [x] TypeScript 类型检查通过（rock-llm-relay / rock-tasks / rock-bot-manager tsc 通过）
- [x] oxlint 通过（rock 改动文件 0 warning / 0 error）
- [x] 功能验证：MCP `tools/call` 带已登记 token 放行、未登记 403、body 原样透传

## 6. 踩坑记录

- 全局 bot token 的 marker 是 `project=`（空），原 `project=([^\s\]]+)` 正则不匹配，需放宽为 `([^\s\]]*)` 并让 `verifyProjectTokenClaim` 对空 projectId 走默认 key。
- 登记表主键用 marker 原文（`raw`），需在 `extractProjectTokenClaims` 捕获 `match[0]`，否则验签后无法回填 token 串。
- relay 的 store 路径依赖 `rockWorkspace.rockDataDir()`（workspace ready 后才可用），用 lazy `() => RelayStorePaths` 解析，避免启动时序问题。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
