# Development: REQ-0238_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0238_DEVELOPMENT |
| 关联 Requirement | [REQ-0238](../requirement/REQ-0238_PROJECT_CARD_BOT_ALIGN.md) |
| 所属 Feature | —（foundation/project，功能文档待完善） |
| 所属 Plan | [PROJECT_CARD_BOT_ALIGN_PLAN](../plan/PROJECT_CARD_BOT_ALIGN_PLAN.md)（PLAN-0300） |
| 所属项目 | Seagull |
| Agent Name | lead（bot B0005 产品技术Leader） |
| Agent Session | session-dc123087-bd97-40e0-b5d5-829daa9ffea0 |
| 开发日期 | 2026-12-16 |
| 状态 | 已完成 |

## 2. Commit 记录

| Commit | 说明 |
|--------|------|
| `97e31bc9` | feat(backend): GET /projects 返回 botCount |
| `13b85a96` | feat(frontend): 项目卡片对齐 Bot 卡片并统一详情页 Bot 文案 |

## 3. 实现摘要

项目列表接口按 `projectId` 聚合 bot 数量并注入 `botCount`（agents 服务异常时兜底 0，不阻塞列表）；项目卡片重写为 header/body/footer 三段结构以对齐 Bot 卡片；项目详情页用户可见「Agent/Agents」文案统一为「Bot/Bots」，代码标识符与函数名保持不变。

## 4. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/src/modules/projects/projects.service.ts` | `ProjectResponse` 新增 `botCount?: number`；`getAllProjects` 按 projectId 聚合 bot 数注入响应；新增 `countBotsByProject` helper（调用 `agentClientService.getAllAgents()`，try/catch 打 warn 兜底空映射）；单条详情接口不变 |
| `app/backend/src/modules/projects/projects.service.spec.ts` | 新增单测：验证按 projectId 聚合 bot 数、无 bot 项目为 0、agents 服务异常时不抛错且 botCount 兜底 0 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/types/index.ts` | `Project` 新增可选字段 `botCount?: number` |
| `app/frontend/src/pages/ProjectList.tsx` | 卡片重写为 header（左 slug / 右状态）+ body（名称/描述、「n 位管理员 + n 位成员」、Bot n、本地目录）+ footer（左当前用户角色 / 右外部链接，无链接不显示）；新增 `current-user` 查询与 `CommandLineIcon`、`UserIcon`；移除创建时间与旧 Badge 状态块；列表副标题「分配 Agent」保持不变 |
| `app/frontend/src/pages/ProjectDetail.tsx` | 用户可见文案 Agent/Agents → Bot/Bots（头部统计、tab 标签、项目 Bots 区块标题/按钮/说明/空态、移除 aria-label、移除确认弹窗、API Key 说明与可访问数、添加 Bot 弹窗标题/placeholder/空态、toast）；代码标识符/服务方法/类型名不变 |

### 数据库 / Schema

无。

## 5. 验证结果

- [x] 后端单元测试：`npx jest src/modules/projects --runInBand` 通过（2 suites / 6 tests）
- [x] 后端 Lint：`npx eslint src/modules/projects/projects.service.ts src/modules/projects/projects.service.spec.ts` 通过
- [x] 前端构建：`npm run build`（`tsc && vite build`）通过
- 后端 `npx tsc --noEmit -p tsconfig.json` 仅有 `apps/agents/src/modules/mcp-client/mcp-client.controller.ts` 的既有 TS4053 报错（与本次改动无关，改动文件无类型错误）
- 功能验证：列表卡片按新结构展示 slug/状态/成员数/Bot 数/角色/外部链接；详情页无残留用户可见「Agent」文案

## 6. 踩坑记录

- 后端 `getAllProjects` 中 `toProjectResponse(p)` 的 `id` 为 Mongoose 文档虚拟字段，聚合 map 用同一 `p.id` 作为 key 才能命中。
- `ProjectList.tsx` 移除状态 Badge 后不再使用的 `Badge` 引入需一并删除，避免 `noUnusedLocals` 构建失败。
- 列表页副标题「分配 Agent 和 API Key」按需求不在本次改名范围内，保持原样。

## 7. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
