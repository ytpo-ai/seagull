# Requirement: REQ-0238_PROJECT_CARD_BOT_ALIGN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0238 |
| 所属 Feature | —（foundation/project，功能文档待完善） |
| 所属 Plan | [PROJECT_CARD_BOT_ALIGN_PLAN](../plan/PROJECT_CARD_BOT_ALIGN_PLAN.md)（PLAN-0300） |
| 所属项目 | Seagull |
| Agent Name | lead（bot B0005 产品技术Leader） |
| Agent Session | session-5c02f296-042f-48f0-96d9-c416cac03df9 |
| 关联 Commit | `ac0cdbe3 docs(plan): PLAN-0300 项目卡片对齐 Bot 卡片 + 详情页 Agent→Bot（plan + REQ-0238）` |
| 状态 | draft |
| 创建日期 | 2026-12-16 |
| 最后更新 | 2026-12-16 |

## 2. 需求描述

### 2.1 背景

项目列表卡片与 Bot 卡片设计不统一；项目详情页仍使用「Agent」文案。

### 2.2 目标

1. 项目卡片改为 header/body/footer 三段结构，对齐 Bot 卡片。
2. 项目详情页用户可见「Agent/Agents」文案统一为「Bot/Bots」。

### 2.3 验收条件

- [ ] `GET /projects` 返回项含 `botCount`（= 该项目 bot 数），agents 服务异常时 `botCount` 为 0 且不报错。
- [ ] 项目卡片 header 左侧显示 slug、右侧显示状态（活跃/已禁用）。
- [ ] 卡片 body 显示「n 位管理员 + n 位成员」（成员 = memberIds 总数）与「Bot n」。
- [ ] 卡片 footer 左侧显示当前用户角色（管理员/成员/非成员），右侧仅在 `externalLink` 存在时显示「外部链接」。
- [ ] 项目详情页所有用户可见「Agent/Agents」文案已改为「Bot/Bots」；代码标识符/函数名/类型名未变。

## 3. 技术方案摘要

详见 [PROJECT_CARD_BOT_ALIGN_PLAN](../plan/PROJECT_CARD_BOT_ALIGN_PLAN.md) §5（文件级实施指导）。

### 影响范围

- **后端**：`app/backend/src/modules/projects/projects.service.ts`（`ProjectResponse.botCount` + `getAllProjects` 聚合 + `countBotsByProject` helper）。
- **前端**：`app/frontend/src/types/index.ts`、`app/frontend/src/pages/ProjectList.tsx`、`app/frontend/src/pages/ProjectDetail.tsx`。
- **数据库**：无。
- **API**：`GET /projects` 新增可选字段 `botCount`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0238_DEVELOPMENT.md) | 待创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 创建时间按最新需求从卡片 footer 移除。
- 「Agent→Bot」仅限项目详情页；列表页副标题不在范围内。
