# Requirement: REQ-0121_ROCK_BOT_CARD_ALIGN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0121 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_BOT_MANAGER_UI_ALIGN_PLAN](../plan/ROCK_BOT_MANAGER_UI_ALIGN_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-23 |
| 最后更新 | 2026-11-23 |

## 2. 需求描述

### 2.1 背景

Seagull 的 AgentBot 卡片已收敛为「名片」结构（`REQ-0116`）：名称可点进入详情、指标以 chips 呈现、次要/危险操作收进 footer 的「…」菜单、单卡可见操作受控。Rock 的 bot 卡片仍把六个按钮平铺在底部，既拥挤又与 Seagull 侧不一致。

### 2.2 目标

- 卡片结构对齐 Seagull（`app/frontend/src/components/agents/AgentCard.tsx`），字段按 Rock 现有数据映射。
- 卡片只呈现「待办动作」，且这些按钮放在 footer 内、「…」菜单左侧：未绑定 → 「待绑定」；已绑定未部署 → 「部署」+「调试」；已部署 → 无按钮；专属助理 → 无按钮。
- LLM 代理不进卡片（迁到详情抽屉的独立 Tab）。
- 危险操作（删除）与次要操作（编辑）收进 footer「…」菜单。
- 部署/调试失败不写在卡片上，改到页面头部提示条。

### 2.3 验收条件

- [x] 卡片自上而下为：名片头（图标 + 可点击名称 + 角色 + 来源 Tag + 运行状态）、指标 chips（模型 / 执行工具 / 部署状态）、footer（所属项目 + 待办动作 + 「…」）。
- [x] 来源 Tag 与运行状态与 Bot 名称同一行、右对齐（不再居中于「名称 + 角色」两行块）。
- [x] 卡片与详情页的每个动作按钮都带与语义相符的图标（绑定=链接、部署=上传、调试=播放、编辑=铅笔、删除=垃圾桶、更多=省略号、重试=刷新、查看会话=外链、关闭=叉）。
- [x] 名称点击打开详情抽屉；footer「…」菜单含「详情 / 编辑（本地 bot）/ 删除（可删 bot）」。
- [x] 未绑定 bot 只显示「待绑定」按钮，点击打开绑定弹窗（弹窗内选择 + 确认）。
- [x] 已部署 bot 的卡片不出现部署、调试、LLM 代理按钮。
- [x] 部署失败 / 调试失败只在页面头部提示条显示（含 bot 名、原因与重试/查看会话入口），卡片不渲染错误文本。
- [x] 专属助理卡片不出现待绑定/部署/调试按钮。
- [x] 卡片与详情抽屉共用同一判定模块（`client/bot-card-state.ts`），不存在两套规则。
- [x] 全部颜色/圆角/间距走 `--dsw-*` token，明暗主题可用。

## 3. 技术方案摘要

| 位置 | 变更 |
|------|------|
| `client/bot-card-state.ts`（新增） | `supportsTools` / `boundToolType` / `cardCtas` / `detailActions` / `bindLockedReason` / `isDeployable` 纯函数 |
| `client/RockBotManagerSection.tsx` | 页头（标题 + 描述 + 部署/自定义 bot）、头部失败提示条、带图标搜索、卡片重构（footer 内动作）、`cardMenu` / `bindTarget` / `deployConfirm` 状态 |
| `client/rock-bot-manager.module.css` | `.pageHeader` / `.cardIdentity` / `.cardTitleRow` / `.cardHeaderMeta` / `.cardAvatar` / `.cardNameButton` / `.cardChips` / `.cardChip` / `.cardChipMuted` / `.cardFooter` / `.cardFooterActions` / `.cardProject` / `.alertStack` / `.pageAlert` |
| `client/locales.ts` | `page.title` / `page.description` / `role.none` / `bind.pending` / `card.more` / `detail.*` / `debug.unbound` / `form.hint.tool` / `form.tool.clear` / `alert.*` / `deploy.confirm.*` / `bind.*` |

### 影响范围

- **后端**：无（仅复用既有 Remote）。
- **前端**：`rock-bot-manager` 面板卡片与页头。
- **数据库**：无。
- **API**：无新增。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0121_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- Seagull 卡片的「描述 / 能力 / 技能数」在 Rock 侧没有对应数据，故不占位：Rock 用「来源 Tag + 模型 + 执行工具 + 部署状态」表达同等信息层次。
- 部署失败的 bot 在卡片上仍显示「部署」（文案为「重新部署」）与「调试」，与「未部署才显示」一致。
- 点击卡片空白处不触发跳转，避免嵌套按钮冲突；入口为名称与「…」菜单。
- footer 的顺序固定为：所属项目（左）→ 待办动作 → 「…」菜单（右），动作区右对齐。
- 名片头内部结构为「头像 + （名称行：名称 + 来源/状态）+ 角色行」，状态因此天然与名称基线对齐，不依赖固定高度。
- 部署失败的提示条不会被右键关闭；它对应用户仍需处理的 Rock 记录失败态。
