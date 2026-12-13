# Requirement: REQ-0224 Rock 工作区/数据目录锚点重构

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0224 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-662c31a5-472f-4d6d-a52f-04eddebf6eb5 |
| 状态 | in-review |
| 创建日期 | 2026-12-12 |
| 最后更新 | 2026-12-13 |
| 关联 Commit | `e6f74226` docs(plan): REQ-0224 归为 PLAN-0224 增强（工作区/数据目录锚点重构） |

## 2. 需求描述

### 2.1 背景

Rock 的 9 个插件把状态路径硬编码为 `../.rock/*`（**相对 rock 仓库目录**，非相对 workspace），`.rock` 与 `projects` 并未真正锚定到 onboarding 时设定的 workspace 根；且 workspace 根定义文件 `workspace.json` 存放在 `workspace/.rock/` 内，形成自引用（要定位 `.rock` 需先知道 workspace 根，而 workspace 根又写在 `.rock` 里）。

结果：rock 仓库移动（`workspace/rock → rock`）即导致 `.rock` 失联；不同开发者无法各自设定独立 workspace 并让系统可靠解析。

### 2.2 目标

建立「稳定引导层 + workspace 数据层」两层解耦：

1. **引导层**：workspace 根指针 `workspace.json` 与身份密钥（`connector-key.json` / `relay-key.json`）存入 DSH 家目录 `~/.rock`（per-user、bootstrap-only，用 `@deepseek-ai/dsh-home-paths` 解析）。
2. **数据层**：`.rock/`（bindings / deployments / bots / claims / 日志等运营数据）、`projects/`、`.tasks/` 全部由 workspace 根推导（`<root>/.rock` 等）。
3. 所有插件的 `DEFAULT_*_PATH` 从 `'../.rock/*'` 改为「由 `ctx.rockWorkspace.rootPath()` 推导」。
4. onboarding 首次设置 workspace：写 `~/.rock/.../workspace.json` → 建 `<root>/.rock/` + `<root>/projects/`。
5. 迁移现有 `workspace/.rock/*` → 新锚点（幂等，不覆盖已有数据）。

### 2.3 验收条件

- [x] 移动 rock 仓库到任意路径后，`.rock` / `projects` 仍落在 onboarding 设置的 workspace 下，`../.rock` 不再被依赖
- [x] 新开发者首次 onboarding → 写 `~/.rock/.../workspace.json` → 建 `<root>/.rock/` + `<root>/projects/`
- [x] 迁移后 connector-key / relay-key / bindings / deployments / bots / claims 不丢
- [x] `rock-workspace` 单测覆盖迁移幂等 + 路径推导；相关既有单测不回归

## 3. 技术方案摘要

详见 [ROCK_TASK_ARCHIVE_PLAN](../plan/ROCK_TASK_ARCHIVE_PLAN.md) §8（含文件级指导说明）。

### 影响范围

- **后端**：无（seagull 云端不改）
- **rock**：`rock-workspace`、`rock-onboarding`、`rock-tasks`、`cloud-llm-adapter`、`rock-llm-relay`、`rock-bot-manager`、`rock-tool-inventory`、`gateway-reporter`、`seagull-identity`
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0224_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| | | |

## 5. 备注

- **身份密钥归家目录（选型 A）**：connector-key / relay-key 归 `~/.rock`，换 workspace 不丢身份；onboarding 顺序不变（key 先、workspace 后）。
- 前置：REQ-0072（Rock 本地工作空间，PLAN-0224）、REQ-0158（任务归档 `.tasks`）、ROCK_PROJECT_WORKSPACE_PLAN（PLAN-0231）。
