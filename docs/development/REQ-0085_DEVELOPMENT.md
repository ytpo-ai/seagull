# 开发记录：REQ-0085_BOT_ACTION_FAILURE_FEEDBACK

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0085_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

创建/删除/重绑失败不再静默：创建/编辑失败弹窗内 in-place 错误，删除/重绑失败 Toast 反馈（失败保留原数据）。

## 2. 代码改动点（Rock 仓库）

| 文件 | 改动 |
|---|---|
| `rock-bot-manager/src/client/RockBotManagerSection.tsx` | `submit`/`rebind`/`confirmDelete` 增加失败分支；`toast` 增加 success 标记 |
| `rock-bot-manager/src/client/locales.ts` | 新增 `toast.updated` 文案 |

## 3. 验证

- `vitest` 19/19；`pnpm run typecheck` PASS。

## 4. 待办 / 限制

- Toast primitive 仅 `tone="success"`，失败 Toast 复用无 tone 文本（无 error glyph）。
