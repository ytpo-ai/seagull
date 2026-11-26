# Requirement: REQ-0146_ROCK_LOG_REFRESH_FILTER_ADAPTER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0146 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / LLM Relay / 可观测） |
| 所属 Plan | [ROCK_LOG_PAGE_REFRESH_FILTER_ADAPTER_PLAN](../plan/ROCK_LOG_PAGE_REFRESH_FILTER_ADAPTER_PLAN.md) |
| 需求管理 ID | — |
| Agent Name | dsh |
| Agent Session | session-6adcb7fb-a866-438b-9493-618515da1b52 |
| 状态 | in-review |
| 创建日期 | 2026-11-26 |
| 最后更新 | 2026-11-26 |
| 分支 | Rock 仓库 `rock/connector-client`；文档改动在 Seagull 仓库（本仓库） |

## 2. 需求描述

### 2.1 背景

Rock 工作台日志页只能看一份全量倒序列表：没有刷新入口、不能按 Bot 过滤、也看不到 Rock 自己 agent 的模型请求（`cloud-llm-adapter` 链路完全不记录）。排查「某个 bot 刚才发了哪些请求、消耗多少 token」时既定位不到行，也不知道该看哪里。

### 2.2 目标

1. 日志页加**刷新**：重置到第一页重取，保留当前 Bot 筛选与每页条数。
2. 日志页加 **Bot 筛选**：`全部 Bot` + 身份 claim/assistant/本地 bot；两个日志 Tab 同时生效，且按 bot 在**服务端过滤后再分页**。
3. 日志页加**每页条数设置框**：默认 50，推荐 20/50/100/200 + 手动填写（1–500）。
4. 新增 **Adapter 请求 Tab**：`cloud-llm-adapter` 每次模型调用落一条日志并落盘，支持完整历史向上滚动翻页与按 Bot 过滤。
5. relay 转发日志保持**无 token 字段**（本次明确不补）。

### 2.3 验收条件

- [x] `@rock/rock-log-store` 提供 `RotatingJsonlLog<T>`：1MB 滚动 / 10 分片 / 500 条内存环 / `count(key?)` / `page(offset, limit, key?)` / `keys()` / `load` / `flush`；写盘失败只走 `onError`。
- [x] 构建全量缓存前先等未落盘的写操作落定，缓存不丢环内条目（单测覆盖「append 后立刻读」）。
- [x] `rock-llm-relay` 复用共享 store；`logPage` / `logCount` 支持 `botId`；新增 `logBotIds()`。
- [x] `cloud-llm-adapter` 记录每次请求：`timestamp` / `startedAt` / `durationMs` / `agentBotId` / `botName` / `toolType` / `provider` / `wireProtocol` / `sessionId` / `requestModel` / `boundModel` / `messageCount` / `toolCount` / `status` / `error` / `tokens{input,output,reasoning,cacheRead,cacheWrite,total}`。（`GenerateOptions.purpose` 在当前构建里是 `never`（`LlmRequestPurposeMap` 为空），故不记录该字段。）
- [x] 请求失败（上游 4xx/5xx、传输失败）与提前断流都各落一条并带 `error`；成功路径不带 `error`；未报 usage 时 `tokens` 缺省。
- [x] `llm-cloud.logPath` 可配置，默认 `../.rock/llm-adapter-logs.jsonl`。
- [x] `rockObservability` Remote：`relayLogs(offset, limit, botId?)` / `relayLogCount(botId?)` / `adapterLogs(offset, limit, botId?)` / `adapterLogCount(botId?)` / `bots()`；任一插件缺失时读作空 / 0 / 空列表。
- [x] `bots()` 顺序为 claims → assistants → 本地 bot，且按 id 去重；无名称时回退 id。
- [x] 日志页顶部工具条：刷新按钮（加载中禁用）、Bot `Menu`、每页条数按钮；`LogDisplayDialog` 提供 4 个推荐值 + 手动输入，非法值给出错误并禁用「应用」。
- [x] Tab 为 转发日志 / Adapter 请求（会话聚合 Tab 暂不展示，Host 侧 fold 与 `rows()` 保留）；改 bot 或每页条数后两张日志表都从第一页重取。
- [x] Tab 激活态下划线使用面板背景色（`--dsw-alias-bg-base`），即分隔细线在选中项下断开；选中文案提升到 `label-primary`。
- [x] 文案全部走 `locales.ts`（中英）；控件复用 `ui-primitives`，颜色用 `--dsw-*` token。
- [x] 主链路零回归：`vitest run packages/rock` 262 passed；`tsc -b`（host 四包 + client）通过；`run-oxlint.ts` 0 error。

## 3. 技术方案摘要

- **共享存储**：`@rock/rock-log-store` 的 `RotatingJsonlLog<T>` 泛型化原 relay store，新增 `keyOf` 与按 key 的 `count`/`page`/`keys`；`buildFullCache()` 前 `await writeChain`。
- **adapter 记录点**：`stream()` → `run()`（原逻辑）+ `finally` 里的 `record()`；`run()` 写 `report.status` / `report.wireProtocol`，`parseSse()` 累积 `usage` 并置 `report.completed`；未收到 finish 时 `record()` 写入截断诊断。
- **身份增强**：`enrichRequestLog()` 用 `seagull-identity` 的 claims ∪ assistants 补 `botName` / `boundModel`，`toolBindingOf` 补 `toolType`；无 `agentBotId` 或未挂 identity 时原样返回。
- **Remote 面**：relay 与 adapter 共用 `LogSource` 结构类型，缺服务时返回空；`bots()` 合并 identity 与 `rockBots`。
- **Client**：`usePagedLogs(load, count, pageSize, revision)` 承载分页状态，`revision` 由刷新按钮 / 筛选变化递增；`LogDisplayDialog` 用 `Modal` + `Pill` + `Input`，`parsePageSize` 校验 1–500。

### 影响范围

- **Rock 仓库**：新增 `packages/rock/rock-log-store`；`rock-llm-relay`、`cloud-llm-adapter`、`rock-observability` 三个包改动；`tsconfig.base.json` / `tsconfig.host.json` 注册。
- **Remote API**：`relayLogs` / `relayLogCount` 增可选参数；新增 3 个方法（typert 声明已重生成）。
- **配置**：新增 `llm-cloud.logPath`。
- **Seagull 后端 / 数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

- 单次 session 内完成，未单独落 `docs/development/`；实现摘要见 §3 与 plan §4。

### 4.2 Fix

| 编号 | 现象 | 修复 | 日期 |
|---|---|---|---|
| — | 会话 Tab 无用且占位；Tab 激活态蓝色下划线抢夺工具条按钮的强调色 | 移除会话 Tab（含表格与文案，Host 数据面保留）；激活态下划线改为面板背景色，选中文案用 `label-primary` | 2026-11-26 |

### 4.3 代码位置

| 类型 | 路径 |
|---|---|
| 新增包 | `workspace/rock/packages/rock/rock-log-store/`（`src/index.ts` / `README.md` / `tests/log-store.spec.ts`） |
| relay | `workspace/rock/packages/rock/rock-llm-relay/src/index.ts`（`src/log-store.ts` 删除） |
| adapter | `workspace/rock/packages/rock/cloud-llm-adapter/src/{index,adapter,types}.ts` / `tests/cloud-llm-adapter.spec.ts` |
| 面板 Host | `workspace/rock/packages/rock/rock-observability/src/{index,types}.ts` / `tests/log-sources.spec.ts` |
| 面板 Client | `workspace/rock/packages/rock/rock-observability/src/client/{RockObservabilitySection.tsx,paged-logs.ts,LogDisplayDialog.tsx,locales.ts,rock-observability.module.css}` / `tests/rock-observability.client.spec.tsx` |

## 5. 验证记录

| 检查 | 命令 | 结果 |
|---|---|---|
| 单测 | `npx vitest run packages/rock` | 33 files / 257 tests passed |
| 类型 | `npx tsc -b`（rock-log-store / rock-llm-relay / cloud-llm-adapter / rock-observability + client） | 通过 |
| 类型声明 | `node --import tsx/esm scripts/generate-typert.ts` | 46 artifacts |
| Lint | `npx tsx scripts/run-oxlint.ts packages/rock/{rock-log-store,rock-llm-relay,cloud-llm-adapter,rock-observability}` | 改动文件 0 error；仅 `cloud-llm-adapter/tests/wire-protocol.spec.ts` 余 9 条既有问题（未改动该文件，HEAD 同样存在） |
| 打包 | `npx tsdown --filter ...`（host）+ 包内 `npx tsdown`（client） | 通过，`lib/client.js` 含新控件 |
