# Requirement: REQ-0247_EXPLICIT_TOKEN_REGISTER_SESSION_INFO

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0247 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_MCP_TOKEN_GATE_PLAN](../plan/BOT_MCP_TOKEN_GATE_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-7276f87c-692f-4528-a681-b9d1cd69ed99 |
| 状态 | draft |
| 创建日期 | 2026-12-18 |
| 最后更新 | 2026-12-18 |

## 2. 需求描述

### 2.1 背景

PLAN-0303 已把 MCP 改走 relay + 登记表门禁，但 token 登记依赖「LLM 消息流里扫 marker」这条隐式路径：受扫描窗口（前 30 条）、marker 精确格式、以及「必须先跑一轮 LLM 才能调 MCP」的顺序耦合影响。本需求把登记改为**显式 MCP 注册**、在 token 中**绑定会话 id**（`agentSessionId`）、并新增按 `rock-session-id` 索引的会话信息表，让 LLM 转发的会话头与「项目合规」判定不再反复扫 message。

### 2.2 目标

1. token 增加 `agentSessionId`（可空），签名负载由 `<projectId>|<botNo>|<ts>` 改为 `<projectId>|<botNo>|<sessionId>|<ts>`。
2. 注册走 MCP：relay 在 `/mcp` 拦截注册工具，验签后写 `relay-session-auth.json`。
3. 新增 `relay-session-info.json`（`rock-session-id` 键，含 `isProjectAuthValidated`）：LLM 路径写，LLM 转发查表补 `x-session-id`（忽略 agent 的 `x-session-id` 头）。
4. 两表均内存 Map + 异步原子落盘，热路径不读文件。

### 2.3 验收条件

- [ ] `seagull-bot-token` 输出 `[SEAGULL-BOT-AUTH v1 project=.. bot=.. agentSessionId=.. ts=.. sig=..]`，`sig = HMAC-SHA256(key, "<projectId>|<botNo>|<sessionId>|<ts>")`；新增 `--session-id` flag（缺省空）。
- [ ] relay 拦截 `tools/call` 的注册工具（`seagull_register_bot_session`，并在 `tools/list` 注入），验签后写 `relay-session-auth[token]`；其他 `tools/call` 查 auth 表放行/403。
- [ ] relay LLM 路径：首次扫到 marker 验签后写 `relay-session-info[rockSessionId]`（含 `isProjectAuthValidated`）；后续同 `rockSessionId` 直接查 info 表放行 + 补 `x-session-id`，不再扫 message。
- [ ] relay 转发忽略入站 `x-session-id`，用 `info.sessionId` 覆写；info 未命中时兜底 `body.sessionId`。
- [ ] 两表落盘（`relay-session-auth.json` + `relay-session-info.json`），重启后恢复。

## 3. 技术方案摘要

- **token 格式（v1 内改，不升版本）**：marker 增 `agentSessionId` 字段；负载增 `<sessionId>`。
- **auth 表**（`relay-session-auth.json`，token 键）：`{ sessionId, botNo, projectId, createTs }`，MCP 门禁用；`isProjectAuthValidated` 移出。
- **info 表**（`relay-session-info.json`，`rock-session-id` 键）：`{ sessionId(agentSessionId), botNo, projectId, createTs, isProjectAuthValidated }`，LLM 路径「项目合规」判定 + `x-session-id` 补头用。
- `rockSessionId = x-rock-session-id` header，缺失则 fingerprint 派生 `rock-relay-<uuid>`。

### 影响范围

- **Rock**：`rock-llm-relay`（`relay.ts` / `store.ts` / `types.ts`）。
- **Seagull**：`tools/seagull-bot-token`（`main.go` / `main_test.go` / `README.md`）、`bot-identity.util.ts`（身份 skill 文案）。
- **数据库**：无（本地 JSON 文件）。
- **API**：relay `/mcp` 增注册工具；MCP `tools/call` 门禁不变（查 auth 表）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0247_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 全局 bot 同样生成 token 且把 marker 写入会话（身份 skill 第 4 步），因此 info 表对全局 bot 也会写入；relay LLM 门禁「强制拒绝」仍只对项目 bot（`if (!isProjectBot) return allowed`），全局 bot 无 marker 时 LLM 放行、`x-session-id` 兜底 `body.sessionId`。
- `isProjectAuthValidated` 在 info 表，供 LLM 路径直接判定项目合规，避免反复扫 message。
- 依赖 PLAN-0301（REQ-0239/0241）、PLAN-0303（REQ-0245/0246）。
- 不修改执行器内核；门禁落在 relay + MCP 配置 + seagull 鉴权层。
