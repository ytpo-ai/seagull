# Plan: Rock Log 页对齐 DSH 会话详情「统计」风格 + 转发日志数据增强

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / LLM Relay / 可观测） |
| 需求管理 ID | REQ-0123 |
| 所属项目 | Rock（`workspace/rock`，`@rock/rock-llm-relay` + `@rock/rock-observability`） |
| OpenCode Session | — |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-23 |

## 2. 背景

Rock 工作台的「Logs」页（`@rock/rock-observability`，`RockObservabilitySection`）当前是两张平铺表格：Relay 转发表（时间 / Bot / 路径 / 模型 / 状态）+ 会话聚合表（会话 / 轮数 / 步数 / 输出 token），无 Tab、无分页、样式是普通表格。

DSH 会话详情的「统计」Tab（`packages/experimental/client-ui-stats`）展示了更可读的观测体验：小字号表格、数字列对齐、时间占比横向柱图、按 turn/step 展开、向上滚动加载更早历史。

同时，转发日志目前只有 `agentBotId`（id，非名字）、没有「请求来源工具」、没有「请求发起→完成用时」，`rockSessionId` 字段虽有但链路未透传（本次不处理）。日志分页只覆盖内存环最近 500 条，落盘 JSONL 的完整历史不可翻页。

## 3. 目标

1. **Log 页拆 Tab**：用 `ui-primitives` 的 `SegmentedTabs` 拆成「转发日志 / 会话」两个 Tab。
2. **转发日志分页**：改为「向上滚动加载更早」的无限滚动；数据读落盘 JSONL，支持**完整历史翻页**（不局限于内存环 500 条）。
3. **表格对齐统计页**：小字号、数字列右对齐、等宽字体；新增「用时」列并画**时间占比横向柱图**（蓝 + 橙分段，仿 stats time composition bar）。
4. **转发日志数据增强**：每条记录补 `botName`（bot 名字而非 id）、`toolType`（请求来源工具，由 bot 绑定反查）、`startedAt`/`durationMs`（请求发起→完成用时）。
5. **`rockSessionId` 暂不处理**：字段保留展示，透传链路留待后续优化（不在本需求范围）。

## 4. 执行步骤

1. [ ] **`rock-llm-relay/types.ts`**：`RelayForwardLog` 增 `botName?` / `toolType?` / `startedAt?` / `durationMs?`。
2. [ ] **`rock-llm-relay/relay.ts`**：`handle()` 收到请求时记 `startedAt`，`record()` 算 `durationMs = now - startedAt`（含失败路径）。
3. [ ] **`rock-llm-relay/index.ts`**：`IdentityLike` 扩到 `name` + `getAssistants` + `toolBindingOf`；`withBoundModel` 重构为 `enrichForwardLog`（解析 `botName` + `toolType` + `boundModel`，claims ∪ assistants 取 `name`/`model`，`toolBindingOf` 取 `toolType`）。
4. [ ] **`rock-llm-relay/log-store.ts`**：新增完整历史分页——启动扫描已有分片（`readdir` + 解析 seq）初始化 `seq`/`fragments`；`buildFullCache()` 按「active 最新 → 分片降序」读 JSONL 构建 newest-first 全量缓存；`append` 时失效/前插缓存；新增 `count()` 与 `page(offset, limit)`。
5. [ ] **`rock-llm-relay/index.ts`（Remote 面）**：`RockLlmRelayService` 增 `logCount()` / `logPage(offset, limit)`（保留 `recentLogs()` 兼容）。
6. [ ] **`rock-observability`（Host + Remote）**：`types.ts` 同步新字段；`index.ts` 把 `relayLogs()` 改为 `relayLogs(offset, limit)` + 新增 `relayLogCount()`（读 `rockLlmRelay` 可选依赖，无 relay 时返回空）。
7. [ ] **`rock-observability`（Client）**：`RockObservabilitySection` 重构——`SegmentedTabs` 拆 Tab；Relay Tab 无限滚动（滚动到顶加载更早一页）+ 统计风格表格（时间 / Bot 名 / 工具 / 会话 / 路径 / 模型 / 状态 / 用时柱图）；Sessions Tab 沿用并统一小字号表格；`locales.ts` 补中英 key；CSS 复用 `--dsw-*` token + 新增时间柱图样式。
8. [ ] **单测 + 验证**：`relay.ts` durationMs 计算、`index.ts` botName/toolType 解析、`log-store.ts` 分片扫描 + `page`/`count`、Remote 分页；`tsc -b`（host + client）+ 相关 lint 通过。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0123 | Rock Log 页对齐 DSH 统计风格（Tab + 无限滚动 + 统计表格）+ 转发日志数据增强（bot 名 / 工具来源 / 用时 + 完整历史） | [REQ-0123_ROCK_LOG_PAGE_STATS_UI](../requirement/REQ-0123_ROCK_LOG_PAGE_STATS_UI.md) | draft |

## 6. 关键影响点

- **Rock 仓库**：`rock-llm-relay`（`types.ts` / `relay.ts` / `index.ts` / `log-store.ts`）+ `rock-observability`（`index.ts` / `types.ts` / `client/RockObservabilitySection.tsx` / `client/locales.ts` / CSS）。
- **Seagull 后端 / 数据库**：无（本地 JSONL 文件，非 DB）。
- **Remote API**：`rockObservability.relayLogs` 签名从无参改为 `(offset, limit)`，新增 `relayLogCount`（typert 客户端产物需重新生成，若有）。

## 7. 风险与依赖

- **日志不阻断转发**：JSONL 追加/分页读取失败仅 `warn`，转发主链路零回归。
- **完整历史分页的内存**：`buildFullCache()` 首次翻页会把全部 JSONL（active + 最多 10 个分片，约 11MB 上限）载入内存构建 newest-first 列表；量级可控，但若单文件上限/分片数调大需重新评估。
- **`rockSessionId` 有值**：本次仅展示字段（当前几乎恒空），透传链路（subagent-* 注入父 DSH session id → 外部工具 CLI 带 header）留待后续优化。
- **`toolType` 来源**：`seagull-identity.toolBindingOf(agentBotId)` 同时覆盖 claimed / local bot；未绑定 bot 的请求来源工具留空显示 `—`。

## 8. 备注

- 映射语义延续 REQ-0112：`mappedModel` = 占位符 `seagull-relay`；`boundModel` = bot 绑定真实模型（claims ∪ assistants 解析）。
- 分支：Rock 仓库 `rock/connector-client`；文档改动在 Seagull 仓库（本仓库）。
- UI 规范：`workspace/rock/docs/rules/UI.md`（复用 `ui-primitives` + `--dsw-*` token，文案 i18n）。
