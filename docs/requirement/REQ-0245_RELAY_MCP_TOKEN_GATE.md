# Requirement: REQ-0245_RELAY_MCP_TOKEN_GATE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0245 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | B0008（全栈开发-Van@dev） |
| Agent Session | session-f70edeac-fcce-4a78-a8aa-7d460040d76f |
| 关联 Commit | be1a1781 docs(plan): PLAN-0303 Bot MCP 工具调用 Token 门禁（plan + requirement） |
| 状态 | draft |
| 创建日期 | 2026-12-18 |
| 最后更新 | 2026-12-18 |

## 2. 需求描述

### 2.1 背景

执行器 MCP 直连 seagull `/api/v1/mcp`、只带 agent key，任何会话（含未激活 bot 身份的会话）都能调 bot 工具。本需求把 MCP 改走 rock relay，由 relay 用 `SEAGULL-BOT-AUTH` token 完成权限验证（登记表查表），并把 relay 的内存态落盘，解决重启丢失。

### 2.2 目标

在 Rock 侧闭环 MCP token 门禁：relay 转发 MCP、按 `botSessionAuth` 查登记表放行/拒、登记表落盘、token 生成默认 key、专属 bot 无 key 停会话、部署配置指向 relay。

### 2.3 验收条件

- [ ] relay 新增 `/mcp` 路径转发：解析 JSON-RPC、取 `params.arguments.botSessionAuth`、查登记表，查不到返回 401/403，查到原样透传（body 不动，含 `botSessionAuth`）到 seagull `/api/v1/mcp`。
- [ ] relay LLM 路径验签通过后，把 token 登记进 `relay-session-auth.json`（键 `botSessionAuth`，值 `{ sessionId, botNo, projectId, createTs, isProjectAuthValidated }`）。
- [ ] relay 落盘 `relay-sessions.json`（fingerprint → DerivedSession[]）与 `relay-session-auth.json`，重启后恢复；原子写、TTL/FIFO 淘汰。
- [ ] `seagull-bot-token` 读不到 `project.json` 时输出 `projectId=''` + 默认 key（`sk-proj-`+64 个 0）签的 token，而非非 0 退出。
- [ ] `rock-tasks` 专属 bot（`projectId` 非空）无 `project.json`（无 key）→ 不启动会话。
- [ ] `rock-bot-manager#resolveMcpChecklist` + 部署技能把 MCP `url` 改为 `{relay}/v1/bots/{no}/mcp`、key 改 relay key。

## 3. 技术方案摘要

- relay 复用现有 `parseRelayRoute`/`sessionIds`/`verifyProjectTokenClaim` 机制；新增 `/mcp` 后缀分支，MCP body 无 `messages`，不做指纹派生、不做 project-token grace gate，只做「查登记表」。
- 登记表主键 `botSessionAuth`（token 串）；登记发生在 LLM 路径 HMAC 验签通过后（`verifyProjectTokenClaim` 通过 → 写登记表）。
- `seagull-bot-token` 读 `project.json`：读到用 `botAuthKey`+`projectId`；读不到用默认 key + `projectId=''`。

### 影响范围

- **Rock**：`rock-llm-relay`、`rock-tasks`、`rock-bot-manager`、`tools/seagull-bot-token`、部署技能。
- **数据库**：无（本地 JSON 文件）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0245_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 PLAN-0301（REQ-0239 项目凭证、REQ-0241 relay 项目 token 门禁）。
- 不修改执行器内核；MCP 门禁落在 relay + MCP 配置。
