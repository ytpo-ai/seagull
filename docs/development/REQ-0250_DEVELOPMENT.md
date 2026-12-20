# Development: REQ-0250_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0250_DEVELOPMENT |
| 关联 Requirement | [REQ-0250](../requirement/REQ-0250_PROJECT_ENABLE_COPY_CONVERGE.md) |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-1a4f7b40-0834-4700-b50c-1dbd65c9c832 |
| 开发日期 | 2026-12-20 |
| 状态 | 已完成 |

## 2. 实现摘要

恢复 REQ-0242 下架的「启用 / 停用」入口，并补两处体验，全部落在 `rock/packages/rock/rock-project-manager`（纯 Rock，不涉及 seagull 云端）：

1. **恢复启用/停用**：项目卡片 footer 的「设置」按钮改为「…」`Menu`（默认折叠），展开含「启用 / 停用」+「目录设置」两项；卡片 header 恢复「已启用 / 未启用」状态 Tag。`enabled` 判定从 `project-activations.json` 记录改为**直接读 `.seagull/project.json` 是否存在**，与「key 可用性」语义一致（部署自动补文件后卡片状态也正确）。
2. **目录重绑定复制 `.seagull`**：目录变化后弹确认框，可把旧目录 `.seagull`（`project.json` + `tasks/`）合并复制到新目录（新增 `@Remote copySeagullDir`）。
3. **key 自动收敛**：`sync()` 尾部新增 `convergeProjectAuthFiles()`，仅对「已存在 project.json 且本地 key ≠ 云端 key」的项目自动改写本地文件；停用项目不自动补写。

不做「重置密钥」（用户明确排除）。

## 3. 代码改动点

| 文件 | 改动说明 |
|------|----------|
| `rock/packages/rock/rock-project-manager/src/index.ts` | `resolveProjectAuth`/`resolver().isProjectEnabled` 的 `enabled` 改为文件存在判定；新增 `@Remote copySeagullDir(projectId, fromDir, toDir)`；`sync()` 尾部调用新增 `convergeProjectAuthFiles()` |
| `rock/packages/rock/rock-project-manager/src/activation.ts` | 新增 `copySeagullInto(fromDir, toDir)`（合并式递归复制 `.seagull`，源缺失返回 false）+ 内部 `copyTree` |
| `rock/packages/rock/rock-project-manager/src/client/ProjectsSection.tsx` | footer 改 `Menu`（`IconEllipsisOutlineRegular` anchor + 启用/停用 + 目录设置）；恢复启用状态 Tag；`remote` 注入补 `enableProject`/`disableProject`/`copySeagullDir`；目录变化后弹复制确认框 |
| `rock/packages/rock/rock-project-manager/src/client/locales.ts` | 补 `enable/disable/card.more/status.enabled/status.disabled/copy.*/toast.enabled/disbled/copied/copied.none`（en/zh 同步） |
| `rock/packages/rock/rock-project-manager/tests/controller.spec.ts` | 新增 `copySeagullDir`（2 例）、`convergeProjectAuthFiles`（2 例）、`enabled` 文件存在判定（1 例） |
| `rock/packages/rock/rock-project-manager/README.md` | 同步「启用/停用恢复 + 目录重绑定复制 + key 收敛」语义与 Remote 清单 |

## 4. 验证结果

- [x] 单元测试通过：`rock-project-manager` 4 个 spec 共 26 用例全绿（新增 5 用例）。
- [x] TypeCheck 通过：`tsc -b tsconfig.json tsconfig.client.json` 全绿（含重新生成 typert 产物后）。
- [x] Lint 通过：改动文件 oxlint 0 error / 0 warning。
- [x] i18n：本次新增文案全部走 `t()`；`verify-client-ui-i18n` 仍报 8 处**既有**硬编码（`rock-console/RockBrandName.tsx`、`rock-tasks/TasksSection.tsx` 的 TOOL_TYPE_LABELS、`rock-project-manager/filter.ts` 的 `projects/` 前缀），均非本次引入。
- 验证说明：`copySeagullDir` 合并复制、停用不自动启用、key 变更自动改写、`enabled` 随文件存在翻转，均有单测覆盖。

## 5. 踩坑记录

- **typert 生成顺序**：新增 `@Remote copySeagullDir` 后，直接跑 `tsc -b` 会报 client 侧 `TypertRemoteNamespace` 缺该方法——因为 `lib/typert.remote-client.d.ts` 是 `@deepseek-ai/dsh-typert-generator` 从 host source 生成的产物，而单跑 `pnpm --filter ... bundle` 不会重生成它。正确顺序：先 `tsc -b tsconfig.json`（host 编译）→ `pnpm exec tsx scripts/generate-typert.ts`（重生成 typert 产物）→ 再 `tsc -b tsconfig.client.json`（client 类型检查）。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
