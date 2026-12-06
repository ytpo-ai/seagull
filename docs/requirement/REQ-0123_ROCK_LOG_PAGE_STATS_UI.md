# Requirement: REQ-0123_ROCK_LOG_PAGE_STATS_UI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0123 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / LLM Relay / 可观测） |
| 所属 Plan | [ROCK_LOG_PAGE_STATS_UI_PLAN](../plan/ROCK_LOG_PAGE_STATS_UI_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-11-23 |
| 最后更新 | 2026-11-23 |
| 分支 | Rock 仓库 `rock/connector-client`；文档改动在 Seagull 仓库（本仓库） |

## 2. 需求描述

### 2.1 背景

Rock 工作台「Logs」页（`@rock/rock-observability`）当前是两张平铺表格，无 Tab、无分页、样式普通。DSH 会话详情「统计」Tab 提供了更可读的观测体验（小字号表格、数字对齐、时间占比柱图、向上滚动加载更早）。同时转发日志缺「请求来源工具」「bot 名字」「请求发起→完成用时」，且分页只覆盖内存环最近 500 条，落盘 JSONL 的完整历史不可翻页。

### 2.2 目标

1. Log 页拆「转发日志 / 会话」两个 Tab（`SegmentedTabs`）。
2. 转发日志改「向上滚动加载更早」无限滚动，读落盘 JSONL 支持完整历史翻页。
3. 表格对齐统计页：小字号、数字右对齐、等宽字体、「用时」列画时间占比横向柱图。
4. 转发日志补 `botName` / `toolType` / `startedAt` / `durationMs`。
5. `rockSessionId` 字段保留展示，透传链路暂不处理。

### 2.3 验收条件

- [ ] `RelayForwardLog` 含 `botName?` / `toolType?` / `startedAt?` / `durationMs?`（在 REQ-0112 字段基础上）。
- [ ] `relay.ts` 记录 `startedAt`，`record()` 算 `durationMs`（成功与失败路径均算）。
- [ ] `enrichForwardLog` 用 `seagull-identity` 解析 `botName`（claims ∪ assistants 的 `name`）、`toolType`（`toolBindingOf`）、`boundModel`；缺省留空。
- [ ] **读时兜底**：`rockObservability.relayLogs()` 对缺失 `botName` / `toolType` / `boundModel` 的旧 JSONL 记录，用 `seagull-identity` 内存数据补充（只补空、不覆盖已烘焙的历史值）。
- [ ] `log-store` 支持完整历史：启动扫描分片初始化 `seq`；`count()` 与 `page(offset, limit)` 按 newest-first 返回；`append` 时缓存前插/失效。
- [ ] `rockObservability` Remote 提供 `relayLogs(offset, limit)` + `relayLogCount()`（无 relay 返回空/0）。
- [ ] Log 页：Tab 拆分；Relay Tab 无限滚动 + 统计风格表格（时间 / Bot 名 / 工具 / 会话 / 路径 / 模型 / 状态 / 用时柱图）；Sessions Tab 保留并统一小字号。
- [ ] 转发主链路零回归：JSONL 追加/读取失败仅 `warn`。
- [ ] 文案走 `locales.ts`（中英）；CSS 复用 `--dsw-*` token 与 `ui-primitives`。

## 3. 技术方案摘要

- **计时**：`handle()` 捕获 `startedAt`（ISO），`record()` 计算 `durationMs`。
- **增强**：`IdentityLike` 扩到 `name`/`getAssistants`/`toolBindingOf`；`withBoundModel` → `enrichForwardLog`。
- **完整历史**：`log-store` 增加 `fragments` 列表 + `scanFragments()`（`readdir` 解析 seq）+ `buildFullCache()`（active → 分片降序，逐文件倒序合并）+ `count()`/`page()`；`append` 前插缓存。
- **Remote**：`relayLogs(offset, limit)` + `relayLogCount()`（async，读文件）；`relayLogs` 对缺失身份字段的旧记录做**读时兜底**填充（`fillForwardLog`，只补空不覆盖）。
- **UI**：`SegmentedTabs` + 无限滚动（scroll 到顶触发 `loadOlder`）+ 统计风格列渲染 + 时间柱图。

### 影响范围

- **Rock 仓库**：`rock-llm-relay`（`types.ts` / `relay.ts` / `index.ts` / `log-store.ts`）+ `rock-observability`（`index.ts` / `types.ts` / `client/RockObservabilitySection.tsx` / `client/locales.ts` / CSS）。
- **Seagull 后端**：无。
- **数据库**：无（本地 JSONL 文件）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0123_DEVELOPMENT.md) | 未开始 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 本需求在 REQ-0112（转发日志基础）之上扩展：分页从内存环扩展为完整 JSONL 历史，UI 从平铺表格升级为统计风格 + Tab。
- `rockSessionId` 透传链路（subagent-* 注入父 DSH session id → 外部工具 CLI 带 header）留待后续优化。
- `toolType` 来源为 `seagull-identity.toolBindingOf`（同时覆盖 claimed / local bot），未绑定 bot 的「来源工具」留空。
