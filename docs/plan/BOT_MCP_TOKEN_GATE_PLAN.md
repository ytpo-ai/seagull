# Plan: Bot MCP 工具调用 Token 门禁（统一 SEAGULL-BOT-AUTH + relay 登记表）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0303 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-f70edeac-fcce-4a78-a8aa-7d460040d76f |
| 关联 Commit | be1a1781 docs(plan): PLAN-0303 Bot MCP 工具调用 Token 门禁（plan + requirement） |
| 状态 | draft |
| 优先级 | critical |
| 创建日期 | 2026-12-18 |

## 2. 背景

执行器（DSH / codex / opencode）的 MCP 配置是 profile 级：直接连 seagull `POST /api/v1/mcp`，只带 bot 的 agent key（`Authorization: Bearer sk-agent-*`）。agent key 只能证明「我是哪个 bot」，证明不了「我是哪个会话 / 是否激活了 bot 身份」。

因此任何会话——含 deepseek 官方渠道直连、未激活 bot 身份的会话——都能用该 key 调用 bot 工具（如 create-bot 等管理能力）；且这类会话不落 seagull、只在本地位执行器，云端无从校验。

三种 bot 会话场景（A/B/C）中，工具可用性应由「bot 身份是否激活」决定：

| 场景 | 启动方式 | bot 身份 | 工具 |
|---|---|---|---|
| A | Rock 派发任务 | ✅ | ✅ |
| B | 激活 `bot-{no}` skill + 选 bot 渠道 | ✅ | ✅ |
| C | 只选 bot 渠道、不激活 skill | ❌ | ❌ |

本 plan 复用 `SEAGULL-BOT-AUTH` token 作为统一门禁凭证，把「工具可用」绑定到「token 已验签登记」。token 的生成/验签 key 沿用 PLAN-0301 的项目凭证模型，并扩展「全局 bot 默认 key」。

## 3. 目标

1. **MCP 改走 rock relay**，权限验证优先在 relay 侧完成（与 LLM 项目门禁同一信任边界）。
2. **全局/专属 bot 都生成 token**：专属 bot 用项目目录 `project.json` 的 `botAuthKey` + `projectId`；全局 bot 读不到 `project.json` 时用 `sk-proj-` + 64 个 0 作为 key、`projectId=''`。
3. **relay 维护 token 登记表** `relay-session-auth.json`（token 为主键）：LLM 路径验签通过即登记，MCP 路径按 `botSessionAuth` 查表、查不到即拒。
4. **relay 落盘**（`relay-sessions.json` 指纹→sessionId + `relay-session-auth.json` token→会话），解决 relay 重启后派生 id 与登记表丢失。
5. **seagull MCP** 新增 relayed 鉴权 + 从 `arguments` 剥离 `botSessionAuth`（工具实现无感知）。
6. **专属 bot 无 `project.json` → 停会话**：Rock 启动前探测 + relay 验签拒，双兜底。

## 4. 执行步骤

1. [ ] Rock relay 落盘：新增 `store.ts` 持久化 `derivedSessions` 与 token 登记表（启动加载、原子写、TTL/FIFO 淘汰）。
2. [ ] Rock relay MCP 分支：`parseRelayRoute` 识别 `/mcp`，解析 JSON-RPC、取 `arguments.botSessionAuth`、查登记表放行/拒、原样透传到 seagull `/api/v1/mcp`。
3. [ ] Rock relay LLM 路径：验签通过后把 token 登记进 `relay-session-auth.json`。
4. [ ] token 生成：`seagull-bot-token` 读不到 `project.json` 用默认 key + `projectId=''`；`rock-tasks` 专属 bot 无 `project.json` 停会话。
5. [ ] 部署配置：`rock-bot-manager#resolveMcpChecklist` + 部署技能把 MCP `url` 改为 relay `/v1/bots/{no}/mcp`、key 改 relay key。
6. [ ] seagull MCP：`mcp.controller` relayed 鉴权 + `mcp.service` 剥离 `botSessionAuth`。
7. [ ] 身份 skill 文案：`bot-identity.util` 全局 bot 也渲染 token 步骤 + 「调用工具带 `botSessionAuth`」指令。

## 5. 文件级实施指导

> development 在独立 session 执行，不带本会话上下文；下表为逐文件改动说明，可直接据此开工。

### Rock 侧（`rock/` 独立仓库）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `packages/rock/rock-llm-relay/src/store.ts`（新增） | 持久化两个 Map：`derivedSessions`、token 登记表；`load()` 启动读、`save()` 原子写（tmp+rename）；TTL（24h）/FIFO 淘汰 | 文件：`../.rock/relay-sessions.json`、`../.rock/relay-session-auth.json` | relay 重启后指纹仍映射同一 `rock-relay-<uuid>`、已登记 token 仍可查 |
| `packages/rock/rock-llm-relay/src/relay.ts` | ① `parseRelayRoute` 增加 `/mcp` 后缀识别；② MCP 分支：解析 JSON-RPC body、取 `params.arguments.botSessionAuth`、查登记表（查不到→401/403）、原样透传（不改 body）到 `${cloudBaseUrl}/api/v1/mcp`；③ LLM 验签通过后调用 `store` 登记 token | `relay-session-auth.json` 结构：键 `botSessionAuth`（token 串），值 `{ sessionId, botNo, projectId, createTs, isProjectAuthValidated }` | MCP 带已登记 token 放行、未登记拒；body 原样透传（含 `botSessionAuth`） |
| `packages/rock/rock-llm-relay/src/index.ts` | 把 `store` 注入 relay；读取 `rockWorkspace.rockDataDir()` 拼文件路径 | — | 落盘路径在 `../.rock/` 下 |
| `tools/seagull-bot-token/main.go` | 读不到 `project.json` 时不再非 0 退出，改为用默认 `sk-proj-`+64 个 0 签 `projectId=''` 的 token | `sig = HMAC-SHA256(key, "<projectId>|<botNo>|<ts>")`；默认 key = `sk-proj-` + 64 个 '0'，`projectId=''` | 无 `project.json` 时输出 `project=`（空）+ 合法 sig |
| `packages/rock/rock-tasks/src/index.ts` | `launchSession` 前：专属 bot（`projectId` 非空）且无 `project.json`（`resolveProjectAuth` 无 key）→ 不启动会话 | 复用 `projectAuthOf(projectId)` | 专属 bot 无 key 不拉起 session |
| `packages/rock/rock-bot-manager/src/index.ts` | `resolveMcpChecklist` 返回 relay MCP url + relay key | `mcpUrl = {relayBaseUrl}/v1/bots/{no}/mcp`，`mcpApiKey = relay key` | 部署清单 MCP 指向 relay |
| `app/data/seed/skills/rock-config-{dsh,codex,opencode}.md` | MCP server 的 `url` 改 relay、`Authorization` 改 relay key；说明 agent 调用工具需传 `botSessionAuth` | MCP server 条目 config | 部署后执行器 MCP 走 relay |

### Seagull 侧（根仓库）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `apps/agents/src/modules/mcp/mcp.controller.ts` | `resolveAuth` 新增 relayed 分支：`x-seagull-relayed: true` + connector key → 解析 `x-seagull-agent-bot-id` 得 bot（对齐 llm-proxy bot 路径鉴权） | 鉴权上下文扩展 `{ mode: 'relayed', agentId, employeeId, connectorClientId }` | relayed 请求按 header 解析 bot；非 relayed 仍走 agent key |
| `apps/agents/src/modules/mcp/mcp.service.ts` | `callTool` 从 `arguments` 提取 `botSessionAuth` 后剥离（忽略、不传工具实现），其余参数交 `ToolExecutionService` | `arguments` 顶层字段 `botSessionAuth`，不进工具 schema | 工具实现收到的参数不含 `botSessionAuth` |
| `apps/agents/src/modules/skills/bot-identity.util.ts` | 全局 bot 也渲染 token 生成步骤 + 「调用工具带 `botSessionAuth`」指令（`buildProjectAuthSection` 不再只对项目 bot 渲染） | 身份 skill markdown 文案 | 全局 bot 身份 skill 含 token 步骤 + MCP 传参说明 |

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0245 | Rock relay MCP token 门禁（转发 + 验签/查登记表 + 落盘 + token 生成默认 key + 专属停会话 + 部署配置） | [链接](../requirement/REQ-0245_RELAY_MCP_TOKEN_GATE.md) | draft |
| REQ-0246 | Seagull MCP relayed 鉴权 + botSessionAuth 剥离 + 身份 skill 文案 | [链接](../requirement/REQ-0246_SEAGULL_MCP_RELAYED_AUTH.md) | draft |

## 7. 关键影响点

- **后端**：seagull MCP 鉴权路径（`mcp.controller`/`mcp.service`）。
- **Rock**：`rock-llm-relay`（MCP 转发 + 登记表）、`rock-tasks`（专属停会话）、`rock-bot-manager`（部署清单）、`seagull-bot-token`（默认 key）。
- **数据库**：无新表；`relay-session-auth.json` 是 Rock 本地文件，非 seagull DB。
- **API**：MCP 端点新增 relayed 鉴权模式；MCP `tools/call` 约定 `arguments.botSessionAuth`。
- **文档**：部署技能、身份 skill 文案、`ARCHITECTURE.md` §10（若未合入则一并落）。

## 8. 风险与依赖

- **跨仓**：改动跨 `rock/`（独立 git 仓库）与根仓库，需分别提交。
- **执行器 MCP 配置迁移**：存量执行器 MCP `url`/`Authorization` 需重新部署才能生效。
- **红线**：不修改 Agent 执行器代码；MCP 门禁全部落在 relay + MCP 配置 + seagull 鉴权层。
- **依赖 PLAN-0301**：token 的 `botAuthKey` 生成/同步链路（REQ-0239）与 relay 项目门禁（REQ-0241）是本 plan 的前置。

## 9. 备注

- token 在 MCP 路径**不上传 seagull、seagull 也不存**；seagull 只信任 relay 的验签结果（connector key + provenance）。
- `relay-session-auth.json` 主键是 `botSessionAuth`（token 串）；`relay-sessions.json` 仍为 `fingerprint → DerivedSession[]`，负责重启后由指纹找回 `rock-relay-<uuid>`。
- grace 期（`projectTokenGraceRequests`）保留，为内存态，不进 `relay-session-auth.json`。
