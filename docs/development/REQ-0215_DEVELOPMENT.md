# Development: REQ-0215_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0215_DEVELOPMENT |
| 关联 Requirement | [REQ-0215](../requirement/REQ-0215_SEED_UPGRADE_NOTICE.md) |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属 Plan | [SEED_UPGRADE_NOTICE_PLAN](../plan/SEED_UPGRADE_NOTICE_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 开发日期 | 2026-12-10 |
| 状态 | 已完成 |

## 2. 实现摘要

把 seed 数据迁移从「阻断式 Setup 门禁」改为「非阻断导航条升级提示」：

- `manifest.json` 内嵌 `changelog`（`version/title/severity/impact/changes`），版本递增即产生待升级提示。
- 后端新增 `resolveSeedUpgrade()`（筛 pending + 取最高 severity）+ `getStatus().upgrade`。
- 前端 `BootstrapGate` 仅拦 `uninitialized`，`migrating` 放行；新增 `SeedUpgradeNotice` 组件（仅管理员可见/触发）。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `app/backend/libs/common/src/bootstrap.constants.ts` | 新增 `SEED_UPGRADE_SEVERITIES` / `SeedUpgradeSeverity` / `SeedChangelogEntry` / `SeedUpgradeInfo` 类型 + `resolveSeedUpgrade()`（筛 pending + 最高 severity） |
| `app/backend/libs/common/src/bootstrap.constants.spec.ts` | 新增 `resolveSeedUpgrade` 单测（6 例） |
| `app/backend/src/modules/bootstrap/bootstrap.service.ts` | `readManifestVersion` → `readManifest`（读 version + changelog）；`getStatus()` 在 `migrating` 时返回 `upgrade` |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/bootstrapService.ts` | 新增 `SeedUpgradeSeverity` / `SeedChangelogEntry` / `SeedUpgradeInfo` 类型；`BootstrapStatusResponse` 增 `upgrade` |
| `app/frontend/src/App.tsx` | `BootstrapGate` 仅拦 `uninitialized`，`migrating` 放行 |
| `app/frontend/src/pages/Setup.tsx` | 撤销阻断式迁移分支，恢复纯首次启动引导 |
| `app/frontend/src/components/SeedUpgradeNotice.tsx` | 新增：导航条提示 + 弹窗（级别 / impact / changes）+「立即迁移 / 稍后」 |
| `app/frontend/src/components/Layout.tsx` | header 接入 `SeedUpgradeNotice`（`isAdminUser` 门控） |

### 数据库 / Schema

| 变更 | 说明 |
|------|------|
| `app/data/seed/manifest.json` | 新增 `changelog` 数组；`version` 10 → 11（含 v10/v11 两条 changelog） |

## 4. 验证结果

- [x] 单元测试通过（`resolveSeedUpgrade` 6 例）
- [x] TypeCheck 通过（前端 `tsc --noEmit`；后端无新增错误）
- [x] 功能验证通过（模拟 `seedManifestVersion=9` → `status=migrating` + `upgrade` 正确；恢复 10 → `ready`/`upgrade:null`）
- 验证说明：legacy 重启后接口实时读 manifest；管理员刷新可看到导航条升级提示。

## 5. 踩坑记录

- 迁移完成判定不能看「步骤状态」：迁移前步骤已是 `done`，worker 执行期间不先置 `running`，只能轮询整体 `status === 'ready'`。
- `seedSkillDocs` 按 `slug = doc.slug || doc.name` 派生，身份模板改名（`Bot-{no}` → `bot-{noLower}`）会遗留孤儿模板；已手工删除旧 `bot-no`（详见关联 Fix）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| 2026-12-10 | 系统初始化页迁移卡死（完成按钮被禁用）+ 孤儿 `bot-no` 身份模板 | [fix](../fix/2026-12-10-bootstrap-migration-stuck.md) |
