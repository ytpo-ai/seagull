# Requirement: REQ-0122_ROCK_BOT_DETAIL_DRAWER

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0122 |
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

Seagull 侧已为 AgentBot 提供独立详情页与「基础信息」Tab（`REQ-0119`）。Rock 侧 bot 没有任何详情视图：模型、协议、上下文窗口、部署时间、失败原因、最近调试结果等信息在卡片上放不下，也不能逐项查看。

### 2.2 目标

- 新增 Bot 详情抽屉（右侧 Sheet，宽 640px），从卡片名称或「…→详情」打开。
- 「基础信息」Tab 展示三组信息：基础信息（名称/角色/来源/所属项目/运行状态）、模型（Provider/模型/协议/上下文窗口/最大输出/输入类型/推理档位）、执行与部署（执行工具/部署状态/最近变更/失败原因/最近调试）。
- 「LLM 代理」Tab（仅认领 bot）与基础信息并列，切换时按需读取清单，逐项可复制。
- 承载全部操作：换绑、部署/重新部署（二次确认）、调试、编辑（仅本地 bot）、删除（有权删除的 bot）。
- 换绑入口不放在抽屉 footer，而是紧跟在「执行与部署 → 执行工具」字段值后面（行内按钮），与它作用的字段放在一起。
- 所有动作按钮都带语义图标（绑定=链接、部署=上传、调试=播放、编辑=铅笔、删除=垃圾桶、关闭=叉、重试=刷新、查看会话=外链）。
- 专属助理：隐藏「执行与部署」段与全部操作，展示一行说明原因。

### 2.3 验收条件

- [x] 名称与「…→详情」都能打开抽屉，抽屉可关闭并回到列表。
- [x] 抽屉宽度 640px（原为 420px 表单抽屉宽度），字段两列排布。
- [x] 抽屉展示基础信息 / 模型 / 执行与部署三段；空值统一显示「—」。
- [x] 未绑定 bot 的执行工具显示「待绑定」，其后的行内绑定按钮文案为「绑定」；已绑定时按钮文案为「更换工具」。
- [x] 已部署 bot 的部署按钮文案为「重新部署」。
- [x] LLM 代理作为独立 Tab 只在认领 bot 上出现；无代理 Tab 的 bot 不渲染 Tab 栏；编辑只在本地 bot 上出现；删除只在 `canDelete` 时出现。
- [x] 专属助理不出现绑定/部署/调试/LLM 代理，且展示 `detail.assistantHint`。
- [x] 调试结果（通过/失败 + 摘要）在抽屉内可见。

## 3. 技术方案摘要

| 位置 | 变更 |
|------|------|
| `client/BotDetailDrawer.tsx`（新增） | 复用 `Modal headless` + `.drawer` 抽屉壳体；`Field` 只读字段；底部操作区按 `detailActions` 渲染 |
| `client/LlmProxyFields.tsx`（新增） | 代理清单内容（Provider / 模型两组可复制字段），由抽屉的代理 Tab 渲染 |
| `client/RockBotManagerSection.tsx` | `detailId` 状态，卡片名称/菜单打开抽屉；`onBind` / `onDeploy` / `onDebug` / `onEdit` / `onDelete` 复用列表动作；代理清单通过 `loadProxy` 按需读取 |
| `client/rock-bot-manager.module.css` | `.detailSection` / `.detailGrid` / `.detailField(Wide)` / `.detailHint` / `.drawerHeading` / `.drawerSubtitle` |
| 数据来源 | 既有 Remote：`listBotsUnified` / `listDeployableBots` / `deploymentState` / `testState` / `getLlmProxy`（仅在代理 Tab 打开时读取） |

### 影响范围

- **后端**：无新增接口。
- **前端**：`rock-bot-manager` 面板新增抽屉组件。
- **数据库**：无。
- **API**：仅消费既有 Remote。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0121_DEVELOPMENT.md)（同批开发，合并记录） | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 选择抽屉而非独立页：Rock 面板是 `main` keyed slot，无前端路由；抽屉与同包既有 `BotFormDrawer` / `LlmProxyDrawer` 的壳体一致，并保留列表上下文。
- 抽屉不提供「查看调试会话」跳转按钮，先展示 session id 与结果摘要；跳转仍是页面头部的调试提示条/进度行。
- 原独立 `LlmProxyDrawer` 已删除，其内容抽为 `LlmProxyFields` 供 Tab 复用；代理不再有独立打开入口。
- 部署状态来自 Rock 本地记录（不实时探测），因此「最近变更」缺失时显示「—」。
