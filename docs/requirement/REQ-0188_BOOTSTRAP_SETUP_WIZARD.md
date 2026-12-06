# Requirement: REQ-0188_BOOTSTRAP_SETUP_WIZARD

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0188 |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SYSTEM_BOOTSTRAP_SEED_PLAN](../plan/SYSTEM_BOOTSTRAP_SEED_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-77959d4e-5c3e-48e2-b6c8-237ca62b5f50 |
| 状态 | done |
| 创建日期 | 2026-11-29 |
| 最后更新 | 2026-11-29 |

## 2. 需求描述

### 2.1 背景

初始化需要用户在界面上完成分步操作（建管理员、选团队模版等），而不是命令行；并在「首次启动/需迁移」时自动引导。

### 2.2 目标

新增前端 Setup 向导页 + 路由守卫，覆盖首次启动分步引导与「需迁移」触发入口，展示初始化进度。

### 2.3 验收条件

- [ ] 路由守卫：`GET /api/bootstrap/status` 为 uninitialized / migration_needed 时重定向到向导。
- [ ] 向导步骤：① 管理员账号（邮箱+密码）→ ② 渠道（可跳过 + 选默认模型；跳过时明确提示「后续需逐个设置 bot 模型」）→ ③ 模型库本地化 → ④ 团队模版单选（软研/市场）+ 角色/工具/半成品 bot 初始化。
- [ ] 每步调用 `POST /api/bootstrap/commands` 触发，并展示进度（轮询 status + 订阅 progress）。
- [ ] 「需迁移」状态提供「执行迁移」入口，完成后进入正常系统。
- [ ] 完成后跳转登录/首页。

## 3. 技术方案摘要

- 新增 `Setup.tsx`（或 `SetupWizard` 组件集），复用现有 UI 规范（`docs/guide/FRONTEND_GUIDELINE.md` / `docs/rules/UI.md`）。
- 路由守卫在 `App.tsx` 路由层拦截，先查 `bootstrap/status`。
- 进度展示复用现有 SSE/轮询模式（参考 meetings 的实时 hooks），或订阅 `bootstrap:progress`（WS）。

### 影响范围

- **后端**：无（依赖 REQ-0188 API）。
- **前端**：新增 Setup 向导页 + 路由守卫 + 进度展示。
- **数据库**：无。
- **API**：调用 `GET /api/bootstrap/status`、`POST /api/bootstrap/commands`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0188_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0187（API + worker）。
