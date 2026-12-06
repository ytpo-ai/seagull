# 开发记录：REQ-0086_LOCAL_BOT_EDIT

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0086_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

本地自定义 bot 增加「编辑」入口（复用 `updateBot`），云端只读不显示编辑；apiKey 留空即保留。

## 2. 代码改动点（Rock 仓库）

| 文件 | 改动 |
|---|---|
| `rock-bot-manager/src/client/RockBotManagerSection.tsx` | 新增/编辑共用一个 Modal；`openEdit`/`submit` 编辑分支；`source==='local'` 显示编辑按钮 |
| `rock-bot-manager/src/index.ts` | `updateBot` 加入注入接口 |
| `rock-bot-manager/src/client/locales.ts` | 新增 `edit`/`form.editTitle`/`form.save` |

## 3. 验证

- `vitest` 19/19；`pnpm run typecheck` PASS。

## 4. 待办 / 限制

- apiKey 明文持久化（既有决策），编辑回填留空避免二次泄漏。
