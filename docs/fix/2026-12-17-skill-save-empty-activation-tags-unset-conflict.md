# 修复：Skill 编辑保存「全员内置 / 部署执行器」不生效（空 activationTags 触发 $set/$unset 路径冲突 500）

## 1. 基本信息

- 标题：updateSkill 对空 activationTags/projectId/promptTemplateRef 走 $unset 时未删除顶层同名字段，导致 $set 与 $unset 同路径冲突返回 500，前端「全员 bot 默认内置 / 部署到执行 Agent」保存不生效
- 日期：2026-12-17
- 负责人：lead
- 关联 Requirement：无（独立 fix，不归属既有 plan/requirement）
- 所属 Feature：[AGENT_SKILL](../feature/AGENT_SKILL.md)
- 所属项目：Seagull
- 内部编号：2026-12-17-skill-save-empty-activation-tags-unset-conflict
- Agent Name：dsh
- Agent Session：session-2b291805-477b-4dfc-931f-874d5b752100
- 关联 Commit：1ebc7525 fix(backend): skill 保存空 activationTags/projectId/promptTemplateRef 时 $set 与 $unset 路径冲突导致 500
- 是否落盘（用户确认）：是

## 2. 问题现象

- 用户侧表现：在 seagull 前端「Skill 管理」编辑 `agent-session-recording` skill，勾选/取消「全员 bot 默认内置」「部署到执行 Agent」后点击「保存修改」，保存不生效（抽屉报 `Internal server error`）。
- 触发条件：被保存的 skill 没有激活标签（`activationTags` 为空数组），前端保存时固定提交 `activationTags: []`，触发后端 `$unset` 清除分支。
- 影响范围：所有无激活标签的 skill（含 seed 内置 skill）在编辑保存时都会失败；受影响字段为 skill 系统属性（`builtinForAllBots` / `deployToExecutor` / `perBotIdentity` / `projectId` / `activationTags` 等）。
- 严重程度：中

## 3. 根因分析

- 直接原因：`SkillService.updateSkill` 中 `updatePayload = { ...updates, updatedAt }` 先把请求体所有字段拷贝进更新对象；随后对「空 `activationTags` / 空 `projectId` / null `promptTemplateRef`」走 `$unset` 分支时，只往 `updatePayload.$unset` 追加清除项，**没有 `delete` 掉顶层同名字段**。Mongoose 将顶层字段并入 `$set`，最终拼出同路径的 `$set` 与 `$unset`，MongoDB 抛 path 冲突 → 500。
- 深层原因：`$unset` 清除逻辑与顶层字段拷贝未做互斥处理，三处 `$unset` 分支均遗漏 `delete`。
- 相关模块/文件：
  - `app/backend/apps/agents/src/modules/skills/skill.service.ts`（`updateSkill` 三处 `$unset` 分支）
  - `app/frontend/src/pages/Skills.tsx`（保存时始终提交 `activationTags`，空数组触发该路径）

## 4. 修复动作

- 修复方案：三处 `$unset` 分支在写 `$unset` 前先 `delete updatePayload.<field>`，消除同路径 `$set`/`$unset` 冲突。
- 代码改动点：
  - `app/backend/apps/agents/src/modules/skills/skill.service.ts`：`activationTags`、`projectId`、`promptTemplateRef` 三个 `$unset` 分支各补一行 `delete updatePayload.<field>`。
  - `app/backend/apps/agents/src/modules/skills/skill.service.spec.ts`：新增回归用例「updateSkill unsets empty activationTags/projectId/promptTemplateRef without $set conflict」。
- 兼容性处理：不改前端、不改数据模型、不改对外接口契约；仅修正 update 时 `$unset` 与顶层字段的互斥。`tools` 模块未使用 `$unset`，无需同步修改。

## 5. 验证结果

- 验证步骤：
  1. `npx jest apps/agents/src/modules/skills/`（4 套件 33 用例全部通过，含新增回归用例）。
  2. `pnpm run build:agents`（`nest build agents` 类型检查通过）。
  3. 重新编译并重启 agents 服务后实测：修复前完整保存 payload（含空 `activationTags`）返回 500，修复后返回 200 且 `builtinForAllBots` / `deployToExecutor` 正确落库。
- 验证结论：通过
- 测试与检查：单测 + 类型检查（build）+ 接口实测

## 6. 风险与后续

- 已知风险：无。
- 后续优化：可抽取统一的 `$unset` 工具方法（写 `$unset` 前自动删除顶层字段），避免后续新增可空字段时重蹈覆辙。
- 是否需要补充功能文档/API文档：否
