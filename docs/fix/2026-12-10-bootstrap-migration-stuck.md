# Fix 记录模板

## 1. 基本信息

- 标题：系统初始化页卡死在 seed 迁移（「完成初始化」按钮被禁用，无法触发迁移）
- 日期：2026-12-10
- 负责人：dsh（lead）
- 关联 Requirement：[REQ-0214](../requirement/REQ-0214_PROJECT_SLUG_AND_EXECUTOR_NO_KEYS.md)（manifest v9→v10 触发本次迁移）
- 所属 Feature：[system/bootstrap](../feature/BOOTSTRAP.md)
- 所属项目：Seagull
- 内部编号：2026-12-10-bootstrap-migration-stuck（文件名即标识）
- Agent Name：dsh
- Agent Session：—
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：打开系统停留在「系统初始化」页，提示「检测到 seed 数据版本变化，请完成迁移以继续使用系统」，但页面上的「完成初始化」按钮处于禁用状态，无法点击继续。
- 触发条件：`app/data/seed/manifest.json` 版本升到 10，而 `system_bootstrap.seedManifestVersion` 仍为 9（REQ-0214 的 v9→v10 变更落地后、迁移未执行时）。
- 影响范围：所有已初始化的既有实例在 seed manifest 版本号递增后都会卡在 Setup 页，系统无法进入正常路由。
- 严重程度：高（阻断所有用户使用系统）。

## 3. 根因分析

- 直接原因：Setup 向导的「下一步 / 完成初始化」按钮 `disabled` 条件为 `stepDone(current.key)`。迁移场景下 5 个步骤在上一版本已完成（status 全为 `done`），`stepIndexFromStatus` 落到最后一步 `onboarding-data`，此时 `stepDone('onboarding-data') === true` → 按钮永久禁用，无法下发迁移命令。
- 深层原因：
  1. 迁移完成判定不能用「步骤状态」——迁移前步骤就已是 `done`，且 `stepOnboardingDataInit` 只有最后才 `setStepState(done)`，执行期间不先置 `running`，前端无法区分「迁移中」与「早已完成」。正确判据是轮询整体 `status === 'ready'`（`seedManifestVersion` 被回填）。
  2. seed 身份模板改名（`Bot-{no}` → `bot-{noLower}`，commit `74146d05`）导致其 slug 从 `bot-no` 变为 `bot-nolower`，`seedSkillDocs` 按 slug 幂等 upsert，改名后创建了新记录、旧的 `bot-no`（仍含 `{projectId}`）成为孤儿。`agent-tool-handler` 的 `.findOne({ perBotIdentity: true })` 命中自然序靠前的旧 `bot-no`，使 v10 的「身份 skill 用 `{projectSlug}` 替代 `{projectId}`」未真正生效。
- 相关模块/文件：
  - `app/frontend/src/pages/Setup.tsx`
  - `app/backend/scripts/bootstrap/bootstrap-steps.ts`（`stepOnboardingDataInit`）
  - `app/backend/scripts/bootstrap/skill-seed-loader.ts`（`seedSkillDocs`）
  - `app/backend/apps/agents/src/modules/tools/builtin/agent-tool-handler.service.ts`、`connectors/llm-proxy/llm-proxy.service.ts`（按 `perBotIdentity` 查模板）

## 4. 修复动作

- 修复方案：
  1. 前端 `Setup.tsx` 新增独立「系统迁移」分支：`status === 'migrating'` 时渲染一键「开始迁移」面板，点击后下发 `onboarding-data.init`，并轮询整体 `status` 直到 `ready`（而非步骤状态），成功即 `onDone()` 刷新进入正常路由；失败/超时展示错误。
  2. 运维侧补跑迁移：向 Redis `queue:bootstrap:commands` 下发 `onboarding-data.init`，worker 消费后回填 `seedManifestVersion=10`、`status=ready`。
  3. 数据清理：删除孤儿身份模板 `agent_skills` 中 slug=`bot-no`、`perBotIdentity=true` 的旧记录，保留 `bot-nolower`（`bot-{noLower}` / `{projectSlug}`）。
- 代码改动点：`app/frontend/src/pages/Setup.tsx`（新增 `migrationRunning` 状态、`startMigration`、`migrating` 渲染分支）。
- 兼容性处理：迁移分支复用现有 `bootstrapService.dispatch('onboarding-data.init')` 与 `getStatus()`，无接口/数据结构变更。

## 5. 验证结果

- 验证步骤：
  1. 下发 `onboarding-data.init` 后，`system_bootstrap.seedManifestVersion` 由 9 → 10，`status=ready`。
  2. `agent_skills` 中 `rock-config-dsh` 已含 `seagull-{no}`、不再含 `seagull-{agentBotId}`；身份模板 `bot-nolower` 含 `{projectSlug}`、不再含 `{projectId}`。
  3. 删除 `bot-no` 后仅剩 1 条 `perBotIdentity` 模板。
  4. 前端 `npx tsc --noEmit` 通过。
- 验证结论：通过。
- 测试与检查：前端 tsc 通过；DB 版本号/模板内容人工核验通过。

## 6. 风险与后续

- 已知风险：`seedSkillDocs` 按 `slug = doc.slug || doc.name` 派生，seed 文件 `name`（或 slug）再次变更时仍可能遗留孤儿模板。当前 `name` 已稳定为 `bot-{noLower}`，短期内不会再触发。
- 后续优化：
  1. 给身份模板 seed 文件固定 `slug`（不随 name 漂移），并让 `seedSkillDocs` 在写入 `perBotIdentity` 模板时清理其它同名模板，彻底消除孤儿。
  2. `stepOnboardingDataInit` 执行前先把 `onboarding-data` 步骤置 `running`，使步骤状态也可区分「迁移中/已完成」。
- 是否需要补充功能文档/API文档：否（本次无接口/数据结构变更）。
