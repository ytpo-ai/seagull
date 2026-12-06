# 开发记录：REQ-0087_BOT_LIST_SEARCH_FILTER

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0087_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

bot 列表增加关键词搜索（按 name）+ 来源筛选（all/claimed/local/assistant）。

## 2. 代码改动点（Rock 仓库）

| 文件 | 改动 |
|---|---|
| `rock-bot-manager/src/client/RockBotManagerSection.tsx` | `search`/`sourceFilter` 状态 + `useMemo` 过滤 + `Input`/`Pill` 控件 |
| `rock-bot-manager/src/client/rock-bot-manager.module.css` | 新增 toolbar/toolbarControls/search/filters |
| `rock-bot-manager/src/client/locales.ts` | 新增 `search.placeholder`/`filter.all`/`empty.filtered` |

## 3. 验证

- `vitest` 19/19；`pnpm run typecheck` PASS。

## 4. 待办 / 限制

- 搜索为简单大小写不敏感子串匹配（bot 列表较小，未接 `TextSearchIndex` 模糊匹配）。
