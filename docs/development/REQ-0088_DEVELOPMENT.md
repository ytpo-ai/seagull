# 开发记录：REQ-0088_ROCK_BOT_UI_COMPLIANCE

## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0088_DEVELOPMENT |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |

## 1. 摘要

UI 规则合规：provider 由自由文本改为下拉（`ctx.llm.listProviders()`）、禁用原因用 `title` 承载、CSS 保持 `--dsw-*` token。

## 2. 代码改动点（Rock 仓库）

| 文件 | 改动 |
|---|---|
| `rock-bot-manager/src/index.ts` | 新增 `providers()` Remote（读 `ctx.llm.listProviders()`）+ `optionalLlm` |
| `rock-bot-manager/src/client/RockBotManagerSection.tsx` | provider 字段改 `Menu` 下拉；重绑/删除禁用 `title` 原因 |
| `rock-bot-manager/src/client/locales.ts` | 新增 `form.providerPlaceholder` |
| `rock-bot-manager/README.md` | 补 `providers()` 说明 |

## 3. 验证

- `vitest` 19/19；`pnpm run typecheck` 涉及包 PASS。

## 4. 待办 / 限制

- CSS 颜色/材质/圆角已走 `--dsw-*`；设计系统无 spacing token，间距仍为字面 px。
