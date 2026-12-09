# Plan: 非阻断式 seed 升级提示（SEED_UPGRADE_NOTICE）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0292 |
| 所属 Feature | [system/bootstrap](../feature/BOOTSTRAP.md) |
| 所属项目 | Seagull |
| 状态 | draft |
| Agent Name | dsh |
| Agent Session | — |
| 创建日期 | 2026-12-10 |

## 2. 背景与目标

**现状**：`app/data/seed/manifest.json` 版本号递增后，`system_bootstrap.seedManifestVersion` 落后即判定 `migrating`，前端 `BootstrapGate` 阻断整个应用、跳转 Setup 页要求强制迁移。

**目标**：改为**非阻断**升级提示：

- 应用正常可用，不再被 Setup 页阻断（仅「首次启动 `uninitialized`」仍走 Setup）。
- 仅管理员在导航条看到「seed 数据有更新」提示（badge）。
- 点击弹出变化详情 + 建议级别（`必须` / `强烈建议` / `建议` / `可以升级`），由用户决定是否迁移。
- 建议级别主要依据「不升级对系统功能的影响」。

## 3. 需求澄清结论（已与用户确认）

1. **全部级别非阻断**：`必须` 只作为最醒目（红色）警告，用户可暂时忽略继续使用。
2. **变化描述与级别来源**：`manifest.json` 内嵌 `changelog`（每次升版本时手写 `title/severity/impact/changes`）。
3. **可见范围**：仅管理员可见并可触发迁移。

## 4. 技术方案

### 4.1 数据模型（manifest changelog）

`app/data/seed/manifest.json` 增加 `changelog` 数组（与 `version`、`bundles` 平级）：

```json
{
  "version": 10,
  "changelog": [
    {
      "version": 10,
      "title": "身份 skill 改用项目 slug + 执行器配置用工号",
      "severity": "strong-recommended",
      "impact": "不升级：bot 身份 skill 仍对外暴露内部项目 id / agentBotId，新渲染规则不生效；不影响既有功能运行。",
      "changes": [
        "seagull-bot-identity 模板：项目 {projectId} → {projectSlug}",
        "rock-config-dsh/codex/opencode：MCP server 名 / env 键 / baseURL 改用工号 no"
      ]
    }
  ],
  "bundles": { }
}
```

- `severity` 枚举：`required`(必须) / `strong-recommended`(强烈建议) / `recommended`(建议) / `optional`(可以升级)。
- 每个版本登记一条；历史上已发布版本可只补最新一条作为 backfill（v10），后续版本逐条追加。

### 4.2 后端（共享常量 + 状态接口）

- 复用现有 `resolveBootstrapStatus`（仍返回 `uninitialized/migrating/ready`，不改变三态语义，保证兼容）。
- 新增 `resolveSeedUpgrade(input)`：`installedVersion < currentVersion` 时，从 `changelog` 筛出 `installed < version <= current` 的 pending 条目（按 version 升序），并取其中最高 `severity` 作为 `recommendation`；无 pending 返回 `null`。
- `BootstrapService.getStatus()` 在 `migrating` 时额外返回 `upgrade` 对象。

### 4.3 前端（门禁 + 导航条组件）

- `App.tsx` `BootstrapGate`：`uninitialized` 才进 Setup；`migrating` 直接放行渲染正常路由。
- 新增 `SeedUpgradeNotice` 组件：管理员在导航条（消息铃铛旁）看到提示 badge；点击弹窗展示「建议级别 + 每版本 title/severity/impact/changes」，按钮「立即迁移 / 稍后」。
- 「立即迁移」复用现有 `onboarding-data.init`（worker 重灌 seed 并回填版本号），轮询 `getStatus` 直到 `status === 'ready'`，成功后提示并自动消失。
- `Setup.tsx` 移除上一版为「阻断迁移」新增的 `migrating` 分支（迁移不再走 Setup）。

## 5. 文件级指导说明（逐文件）

### 后端

**① `app/data/seed/manifest.json`（修改）**
- 新增 `changelog` 数组，登记 v10 一条（title/severity/impact/changes，内容见 §4.1）。

**② `app/backend/libs/common/src/bootstrap.constants.ts`（修改）**
- 新增：
  ```ts
  export const SEED_UPGRADE_SEVERITIES = ['required', 'strong-recommended', 'recommended', 'optional'] as const;
  export type SeedUpgradeSeverity = (typeof SEED_UPGRADE_SEVERITIES)[number];
  export interface SeedChangelogEntry { version: number; title: string; severity: SeedUpgradeSeverity; impact: string; changes: string[]; }
  export interface SeedUpgradeInfo { installedVersion: number; currentVersion: number; recommendation: SeedUpgradeSeverity; pending: SeedChangelogEntry[]; }
  ```
- 新增 `SEVERITY_RANK`（optional<recommended<strong-recommended<required）与 `resolveSeedUpgrade(input: { seedManifestVersion?: number; currentManifestVersion: number; changelog: SeedChangelogEntry[] }): SeedUpgradeInfo | null`。
- `resolveSeedUpgrade` 逻辑：`installed = Number(seedManifestVersion||0)`；`installed<=0 || installed>=current` 返回 null；pending 过滤 + 升序；recommendation 取 pending 内 `SEVERITY_RANK` 最大者。

**③ `app/backend/src/modules/bootstrap/bootstrap.service.ts`（修改）**
- 把 `readManifestVersion()` 扩展为 `readManifest(): { version: number; changelog: SeedChangelogEntry[] }`（读 `manifest.json` 的 `version` + `changelog`，`changelog` 缺省 `[]`）。
- `getStatus()` 内：`const manifest = this.readManifest(); const status = resolveBootstrapStatus({ seedManifestVersion: record?.seedManifestVersion, currentManifestVersion: manifest.version });`；当 `status === 'migrating'` 时计算 `upgrade = resolveSeedUpgrade({ seedManifestVersion: record?.seedManifestVersion, currentManifestVersion: manifest.version, changelog: manifest.changelog })` 并加入返回值。
- 返回类型增加 `upgrade?: SeedUpgradeInfo`。保持其它字段不变（`steps/defaultModelId/installedTeamTemplate`）。

### 前端

**④ `app/frontend/src/services/bootstrapService.ts`（修改）**
- 新增 `SeedUpgradeSeverity` / `SeedChangelogEntry` / `SeedUpgradeInfo` 类型；`BootstrapStatusResponse` 增加 `upgrade?: SeedUpgradeInfo`。
- `getStatus()` 已返回 `response.data`，无需改逻辑，只需补类型。

**⑤ `app/frontend/src/App.tsx`（修改）**
- `BootstrapGate` 判定改为：`s.status === 'uninitialized' ? 'setup' : 'ready'`（去掉 `migrating`）。

**⑥ `app/frontend/src/pages/Setup.tsx`（修改）**
- 删除上一版新增的 `migrationRunning` 状态、`startMigration` 函数与 `if (migrating) { return ... }` 分支，`<p>` 副标题恢复为仅首次启动文案（`migrating` 相关三元可移除）。

**⑦ `app/frontend/src/components/SeedUpgradeNotice.tsx`（新增）**
- Props：`isAdmin: boolean`。
- 状态：`upgrade`（`SeedUpgradeInfo | null`）、`modalOpen`、`migrating`（执行中）。
- 拉取：`isAdmin` 为真时，`useEffect` 挂载调用 `bootstrapService.getStatus()` 取 `s.upgrade`；每 60s `setInterval` 刷新（清理定时器）；迁移成功后立即刷新并关闭弹窗。
- 渲染：`upgrade` 为 null 时返回 null；否则在导航条渲染一个带角标的按钮（如「Seed 更新」+ 级别色点）。点击打开弹窗（复用 Layout 里已有的 `fixed inset-0 bg-black/50` 弹窗样式）。
- 弹窗内容：
  - 顶部：整体建议级别徽标 + `installedVersion → currentVersion`。
  - 列表：`pending` 每条展示 `version + title`、`severity` 徽标、`impact`（「不升级的影响」）、`changes` 列表。
  - 底部按钮：「立即迁移」（`migrating` 时禁用显示「迁移中…」）、「稍后」（关闭）。
- 「立即迁移」：`await bootstrapService.dispatch('onboarding-data.init', undefined)`；随后轮询 `getStatus`（1.5s 间隔，上限 120 次）直到 `status === 'ready'`；成功 toast（复用 `useToast`）并关闭弹窗；失败/超时展示错误。
- 级别徽标色：`required`=红、`strong-recommended`=橙、`recommended`=蓝、`optional`=灰；文案映射 `必须/强烈建议/建议/可以升级`。

**⑧ `app/frontend/src/components/Layout.tsx`（修改）**
- import `SeedUpgradeNotice`；在 `<header>` 内、消息铃铛按钮旁渲染 `<SeedUpgradeNotice isAdmin={isAdminUser(currentUser)} />`。

## 6. 执行步骤（建议顺序）

1. manifest.json 增加 `changelog`（v10 backfill 一条）。
2. `bootstrap.constants.ts` 增加 severity 类型 + `resolveSeedUpgrade` + 单测。
3. `bootstrap.service.ts` 扩展 manifest 读取与 `getStatus().upgrade`。
4. 前端 `bootstrapService.ts` 补类型 + `App.tsx` 门禁 + `Setup.tsx` 清理。
5. 前端新增 `SeedUpgradeNotice.tsx` + 接入 `Layout.tsx`。
6. 验证 + 更新 `docs/feature/BOOTSTRAP.md`（迁移章节改写为非阻断提示）+ 文档索引。

## 7. 验收点

- [ ] manifest `version` 递增且 `changelog` 有对应条目时，`GET /api/bootstrap/status` 返回 `status=migrating` 且含 `upgrade`（`pending` + `recommendation`）。
- [ ] `recommendation` = pending 中最高 severity（required 优先级最高）。
- [ ] `status=migrating` 时应用不阻断、正常进入主界面（`BootstrapGate` 仅拦 `uninitialized`）。
- [ ] 仅管理员（`isAdminUser`）在导航条看到「seed 更新」提示；非管理员不可见。
- [ ] 点击弹窗能看到每条 pending 的 title/severity/impact/changes 与整体建议级别。
- [ ] 「立即迁移」触发 `onboarding-data.init` 并轮询到 `ready`，成功后提示消失、`seedManifestVersion` 追平当前版本。
- [ ] 「稍后」关闭弹窗，提示徽标仍在（可再次打开）。
- [ ] 首次启动（`uninitialized`）仍走 Setup 引导，行为不变。
- [ ] 单测：`resolveSeedUpgrade`（无记录/追平/多版本取最高 severity/空 changelog）；前端 `tsc --noEmit` 通过。

## 8. 关键影响点 / 风险

- **接口**：`GET /api/bootstrap/status` 响应新增 `upgrade` 字段（向后兼容，纯增量）。
- **数据库**：无 schema 变更（`system_bootstrap` 不变）。
- **兼容性**：老实例 `manifest` 无 `changelog` → `upgrade=null` → 不提示也不阻断（`BootstrapGate` 已不拦 `migrating`），属可接受；后续版本一律带 changelog。
- **安全**：`POST /api/bootstrap/commands` 目前公开（首次启动无管理员），前端仅管理员可触发属 UI 级限制；迁移本身幂等非破坏，风险低。后续可考虑对 dispatch 加管理员鉴权（另立需求）。
- **文档**：`docs/feature/BOOTSTRAP.md` 的「迁移」描述需同步改写；`docs/requirement/_INDEX.md`、`docs/plan/_INDEX.md` 登记。
