# Requirement: REQ-0086_LOCAL_BOT_EDIT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0086 |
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

卡片当前只有「重绑执行器 / 测试 / 删除」，本地自定义 bot 无法修改 name / role / llm。底层 `updateBot` Remote（`index.ts` L136）已存在，UI 未暴露。产品确认：本地 bot 可修改/删除，云端 bot 只读。

### 2.2 目标

本地自定义 bot 增加「编辑」入口（改 name / role / llm / 工具），复用 `updateBot`；云端 bot 不显示编辑。

### 2.3 验收条件

- [ ] 本地 bot 卡片有「编辑」入口，云端 bot（claimed/assistant）不显示。
- [ ] 编辑弹窗回填 name / role / provider / baseUrl / model / toolType；apiKey 脱敏或留空。
- [ ] 保存调用 `updateBot`，成功 Toast + 刷新；失败可见反馈（沿用 REQ-0085 规范）。
- [ ] 遵循 UI.md §5（`Modal` / `Menu` / `Input` 复用，禁裸 HTML）。

## 3. 技术方案摘要

- `RockBotManagerSection` 注入 `updateBot` Remote（扩展 `Injected.remote`）。
- 新增编辑弹窗，与新增弹窗共享表单结构（name/role/llm/toolType）；`Modal` 承载。
- `BotRow` 或 `BotDefinition` 已有字段足够回填；apiKey 不回填（留空表示不变）。
- 仅 `source === 'local'` 的卡片显示编辑按钮。

### 影响范围

- **Rock 仓库**：`rock-bot-manager`（`RockBotManagerSection.tsx` + `index.ts` 注入 `updateBot` + `locales.ts` + CSS）。
- **Seagull 后端**：无。
- **数据库**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0086_DEVELOPMENT.md) | done |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- apiKey 明文持久化（现有产品决策），编辑时禁止回填明文，避免二次泄漏。
