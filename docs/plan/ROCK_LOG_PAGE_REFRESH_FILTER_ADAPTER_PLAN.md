# Plan: ROCK_LOG_PAGE_REFRESH_FILTER_ADAPTER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | ROCK_LOG_PAGE_REFRESH_FILTER_ADAPTER（文件名即标识） |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / LLM Relay / 可观测） |
| 需求管理 ID | — |
| 所属项目 | Rock（`workspace/rock`，`@rock/rock-observability` + `@rock/rock-llm-relay` + `@rock/cloud-llm-adapter` + `@rock/rock-log-store`） |
| Agent Name | dsh |
| Agent Session | session-6adcb7fb-a866-438b-9493-618515da1b52 |
| 状态 | done |
| 优先级 | high |
| 创建日期 | 2026-11-26 |

## 2. 背景

Rock 工作台「日志」页（`@rock/rock-observability`，nav 文案「日志」）当前只有两个 Tab：转发日志（`rock-llm-relay` 的 4090 loopback 转发）和会话聚合。三个缺口：

1. **没有刷新入口**：读到的是打开面板那一刻的快照，新的转发/请求必须切 Tab 或重进页面才会更新。
2. **不能按 Bot 筛选**：日志行虽带 `agentBotId` / `botName`，但只有一个全量倒序列表，排查某个 bot 时必须肉眼过滤。
3. **缺 adapter 请求日志**：Rock 内 agent 自己的模型调用走 `@rock/cloud-llm-adapter`（LLM seam → 云端 Proxy / 官方 API），这条链路**完全不记录**，排查「这个 bot 到底发了哪些模型请求、用了多少 token」没有入口。

补记：`rock-llm-relay` 的转发日志**不含 usage/token/缓存字段**（`record()` 在拿到上游 status 后立即落盘，且 `pipeResponse` 逐块字节透传、不解析 SSE）。本次明确**不给 relay 补 token 记录**——需要 token 的场景走 adapter 日志（adapter 自己解析 SSE，能拿到完整 usage）。云端 `llm_logs` 集合已有 relayed 请求的 tokens/cost，Rock 侧不重复抓取。

## 3. 目标

1. 日志页顶部加**刷新**按钮，重置到第一页并重取（含 Bot 筛选与每页条数）。
2. 日志页顶部加 **Bot 筛选**（`全部 Bot` + 身份 claim/assistant/本地 bot 列表），relay 与 adapter 两个 Tab 同时生效，且**在服务端按 bot 过滤后再分页**（不是前端过滤已加载页）。
3. 日志页加**每页条数设置框**：默认 50，给 20/50/100/200 四个推荐值 + 一个手动填写（1–500）。
4. 新增 **Adapter 请求 Tab**：`cloud-llm-adapter` 每次模型调用落一条日志（时间 / Bot / Provider / 协议 / 模型 / 会话 / 状态 / 用时柱图 / 输入→输出 token），落盘 JSONL，重启不丢，支持完整历史向上滚动翻页。
5. 抽出**共享日志存储** `@rock/rock-log-store`，relay 与 adapter 共用一份「大小滚动 JSONL + 内存环 + 按 key 过滤的 newest-first 翻页」，避免复制存储实现。

## 4. 执行步骤

1. [x] **新增 `@rock/rock-log-store`**：`RotatingJsonlLog<T>`（`append` / `recent` / `count(key?)` / `page(offset, limit, key?)` / `keys()` / `load` / `flush`），1MB 滚动、保留 10 个分片、500 条内存环、写盘失败只走 `onError`；构建全量缓存前先 `await writeChain`，避免缓存漏掉未落盘的环内条目。注册到 `tsconfig.base.json` paths 与 `tsconfig.host.json`。
2. [x] **`rock-llm-relay` 迁移到共享 store**：删除本地 `log-store.ts`，`logCount(botId?)` / `logPage(offset, limit, botId?)` / 新增 `logBotIds()`；`keyOf` 取 `agentBotId`。
3. [x] **`cloud-llm-adapter` 请求日志**（不含 `purpose`：当前构建里该选项的类型是 `never`）：新增 `src/types.ts`（`LlmRequestLog` / `LlmRequestTokens`）；`adapter.ts` 把 `stream()` 拆成 `run()` + `record()`，`finally` 里始终上报（成功/失败/提前断流）；`parseSse` 累积 `usage` 并标记 `completed`；`apply` 建 store、`ctx.provide('rockLlmAdapter')`、`onRequest` 用 `seagull-identity` 补 `botName`/`boundModel`/`toolType`；新增 `logPath` 配置（默认 `../.rock/llm-adapter-logs.jsonl`）。
4. [x] **`rock-observability` Host/Remote**：`relayLogs` / `relayLogCount` 加可选 `botId`；新增 `adapterLogs(offset, limit, botId?)` / `adapterLogCount(botId?)` / `bots()`（claims → assistants → 本地 bot，去重）；`types.ts` 镜像 `AdapterRequestLog` / `AdapterRequestTokens` / `BotOption`；重新生成 typert 声明。
5. [x] **`rock-observability` Client**：工具条（刷新 `Button` + `IconRefreshOutlineRegular`、Bot `Menu`、每页条数 `Button` 打开 `LogDisplayDialog`）；Tab 为 转发日志 / Adapter 请求（会话 Tab 后续按评审隐藏）；抽出 `usePagedLogs` 共享分页状态；`locales.ts` 中英 key；CSS 加工具条、对话框与 `colProvider` / `colTokens`；激活态下划线用面板背景色。
6. [x] **测试**：新包 store 分页/滚动/重启/按 key 过滤/写盘失败 7 例；adapter 记录成功/上游失败/传输失败/提前断流/空字段 5 例 + 服务分页 + `enrichRequestLog` 2 例；控制器 log source 5 例；client 工具条/筛选/条数/两表 20 例。
7. [x] **验证**：`tsc -b`（host 四包 + observability client）、`run-oxlint.ts`（改动文件 0 error）、`vitest run packages/rock`（262 passed）、typert 重生成、host + client bundle 构建。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0146 | Rock 日志页刷新 + Bot 筛选 + 每页条数设置，新增 llm-adapter 请求日志 Tab | [REQ-0146_ROCK_LOG_REFRESH_FILTER_ADAPTER](../requirement/REQ-0146_ROCK_LOG_REFRESH_FILTER_ADAPTER.md) | in-review |

## 6. 关键影响点

- **Rock 仓库**：
  - 新增 `packages/rock/rock-log-store`（store + README + tests）。
  - `rock-llm-relay`：删 `src/log-store.ts`，`src/index.ts` 改用共享 store 并加 `logBotIds()`。
  - `cloud-llm-adapter`：新增 `src/types.ts`，`src/adapter.ts`（`run`/`record`/`recordTokens`/`onRequest`），`src/index.ts`（store + service + `logPath` + `enrichRequestLog`）。
  - `rock-observability`：`src/types.ts`、`src/index.ts`（4 个新/改 Remote）、`src/client/RockObservabilitySection.tsx`（重写）、新增 `src/client/paged-logs.ts`、`src/client/LogDisplayDialog.tsx`、`locales.ts`、CSS。
  - `tsconfig.base.json` / `tsconfig.host.json` 注册新包。
- **Remote API 变更**：`relayLogs` / `relayLogCount` 增可选 `botId`；新增 `adapterLogs` / `adapterLogCount` / `bots`。typert 客户端声明已重新生成（可选参数在 wire 层是可选的）。
- **配置新增**：`llm-cloud.logPath`（adapter 日志路径）。
- **Seagull 后端 / 数据库**：无改动（Rock 本地 JSONL）。

## 7. 风险与依赖

- **日志不阻断主链路**：store 写/读失败只经 `onError` → `ctx.logger.warn`，adapter 的 `record()` 在 `finally` 里调用且不抛出；转发/请求主路径零回归（单测覆盖失败路径）。
- **`record()` 时机**：adapter 在 `finally` 上报，流式请求的 `durationMs` 因此含首 token 到流结束的完整时间；relay 仍是「状态即落」，两者口径不同（已在 README 说明）。
- **内存**：首次翻页把活动文件 + 最多 10 个分片（约 11MB 上限）读入内存构建 newest-first 缓存；按 key 过滤在内存做，磁盘无索引。
- **Bot 筛选的数据源**：只列 `seagull-identity`（claims ∪ assistants）+ `rockBots` 本地 bot。历史上出现过但已删除的 bot 只能通过日志行的 `botName` 看到，不出现在下拉里。
- **提前断流**：上游流未发 finish 时 harness 仍会收到合成 `stop`，日志用 `error: 'stream ended before completion'` 记录截断，避免把截断当成功。
- **面板刷新只在手动触发 + 切 pageSize/bot 时**：本次未加自动轮询，避免与 relay 本地文件读取竞争。
- **`GenerateOptions.purpose` 不可用**：`LlmRequestPurposeMap` 在当前构建为空，该选项类型为 `never`，因此请求日志不记录 purpose（否则是死代码）。

## 8. 备注

- 分支：Rock 仓库 `rock/connector-client`（代码改动）；文档改动在 Seagull 仓库（本仓库）。
- UI 规范：`workspace/rock/docs/rules/UI.md`（`Button` / `Menu` / `Modal` / `Pill` / `Input` 复用 `ui-primitives`，`--dsw-*` token，文案入 `locales.ts`）。
- 未纳入本次：relay 日志补 tokens/cache（需改造 `pipeResponse` 做 SSE 旁路嗅探并重排 `record()` 时机）；日志页自动轮询；云端 `llm_logs` 回填。
