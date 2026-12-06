# Requirement: REQ-0087_BOT_LIST_SEARCH_FILTER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0087 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN](../plan/ROCK_BOT_CARD_INFO_AND_INTERACTION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-11-19 |
| 最后更新 | 2026-11-19 |
| 分支 | rock/connector-client（Rock 仓库） |

## 2. 需求描述

### 2.1 背景

面板只有「自定义 bot」按钮，无搜索/筛选，bot 数量增长后无法组织。

### 2.2 目标

列表支持关键词搜索（按 name）+ 来源筛选（claimed / local / assistant）。

### 2.3 验收条件

- [ ] 搜索框按 bot name 过滤（大小写不敏感）。
- [ ] 来源筛选（Pill / SegmentedControl）过滤三来源。
- [ ] 筛选后空态有引导文案。
- [ ] 复用 `ui-primitives`，禁裸 `<input>` / `<select>`。

## 3. 技术方案摘要

- `RockBotManagerSection` 增加 `search` 状态 + `sourceFilter` 状态。
- 复用 `ui-primitives` 的 `Input`（搜索）与 `Pill` / `SegmentedControl`（来源筛选）。
- 过滤纯前端（`bots` 已全量加载），`useMemo` 计算过滤结果。

### 影响范围

- **Rock 仓库**：`rock-bot-manager`（`RockBotManagerSection.tsx` + `locales.ts` + CSS）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0087_DEVELOPMENT.md) | done |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 文案走 i18n（en/zh），不硬编码。
