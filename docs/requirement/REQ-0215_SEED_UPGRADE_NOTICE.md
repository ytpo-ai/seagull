# Requirement: REQ-0215_SEED_UPGRADE_NOTICE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0215 |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SEED_UPGRADE_NOTICE_PLAN](../plan/SEED_UPGRADE_NOTICE_PLAN.md)（PLAN-0292） |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | draft |
| 创建日期 | 2026-12-10 |

## 2. 需求描述

把 seed 数据迁移从「阻断式 Setup 门禁」改为「非阻断导航条升级提示」。

### 2.1 目标

1. `manifest.json` 内嵌 `changelog`：每次升版本登记 `version/title/severity/impact/changes`。
2. 后端 `GET /api/bootstrap/status` 在版本落后时返回 `upgrade`（pending 变化 + 建议级别）。
3. 前端：`migrating` 不再阻断；仅管理员在导航条看到升级提示，点击查看变化详情与建议级别，决定是否迁移。
4. 建议级别 `必须 / 强烈建议 / 建议 / 可以升级`，依据「不升级对系统功能的影响」。

### 2.2 验收条件

- [ ] `manifest.json` 含 `changelog`，每条含 `version/title/severity/impact/changes`。
- [ ] `resolveSeedUpgrade` 正确计算 pending 与最高 severity。
- [ ] `getStatus()` 在 `migrating` 时返回 `upgrade`。
- [ ] `BootstrapGate` 仅拦 `uninitialized`，`migrating` 正常进入应用。
- [ ] 导航条仅管理员可见升级提示；点击展示变化 + 级别；「立即迁移」→ `onboarding-data.init` → 轮询至 `ready`。
- [ ] `Setup.tsx` 不再处理 `migrating`。

## 3. 技术方案摘要

- 后端：`bootstrap.constants.ts` 增 severity 类型与 `resolveSeedUpgrade`；`bootstrap.service.ts` 扩展 manifest 读取与 `getStatus().upgrade`。
- 前端：`bootstrapService.ts` 补类型；`App.tsx` 门禁放宽；新增 `SeedUpgradeNotice` 组件接入 `Layout.tsx`；`Setup.tsx` 移除迁移分支。
- 迁移执行复用现有 `onboarding-data.init`（worker 重灌 seed + 回填版本号）。

### 影响范围

- 后端（Seagull）：`libs/common/src/bootstrap.constants.ts`、`src/modules/bootstrap/bootstrap.service.ts`
- 前端（Seagull）：`services/bootstrapService.ts`、`App.tsx`、`pages/Setup.tsx`、`components/Layout.tsx`、`components/SeedUpgradeNotice.tsx`（新增）
- 数据：`app/data/seed/manifest.json`（新增 `changelog`）
- 测试：`resolveSeedUpgrade` 单测；前端 `tsc --noEmit`
- 文档：`docs/feature/BOOTSTRAP.md`

## 4. 交付物与追溯

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0215_DEVELOPMENT.md) | 待创建 |

## 5. 备注

- 全流程为「旧功能优化」：迁移能力已存在（PLAN-0282 SYSTEM_BOOTSTRAP_SEED_PLAN），本次改交互方式。
- `system_bootstrap` 集合与 worker 执行链不变；仅状态检测接口与前端交互调整。
