# Fix 修复记录规范

`docs/fix/` 管理**修复记录**文档：问题现象、根因分析、修复动作、验证结果。

## 1. 标准流程（开始前 / 执行中 / 结束后）

**开始前**：
1. 读取 `docs/rules/INDEX.md`，确认文档维护规则
2. 明确修复目标与影响范围，按需补充最小修复步骤（可不走完整 plan 审批）
3. 先询问用户是否需要落盘 fix 文档到 `docs/fix/`

**执行中**：
4. 触发标准 Git workflow：创建 fix 分支（`fix/<module>-<brief>`，归属 plan 则 `PLAN-<NNNN>/fix/...`）+ worktree 隔离开发，执行修复开发与验证（见 `GIT_WORKFLOW.MD`）

**结束后**：
5. 修复完成后 commit + 分支收尾（见 `GIT_WORKFLOW.MD`，默认执行，无需询问）
6. 提交后，将修复结果同步写入 fix 文档（若用户同意落盘），并回填 commit `<hash> <subject>` 到 fix 文档「关联 Commit」
7. 如果 fix 关联某个 requirement，更新 requirement 文档的 fix 列表和 feature 追溯表
8. 维护 dailylog（fix 环节执行后）

## 2. Fix 记录要求

- [ ] fix 场景需先询问是否落盘修复文档（`docs/fix/`）
- [ ] 若用户同意落盘，修复完成后必须同步记录修复结果（现象、根因、修复动作、验证结果）
- [ ] fix 文档「基本信息」记录「关联 Commit」（fix 提交 `<hash> <subject>`）+ `Agent Session`（必填）
- [ ] 一个 session 尽量维护一个 fix 文档，文件名稳定、可追踪

## 3. 文件命名与模板

- 文件命名：`YYYY-MM-DD-<brief>.md`（**文件名即标识**，内部编号即文件名），如 `2026-03-22-agentsession-system-user-display-regression.md`。
- 文档模板：`docs/fix/_TEMPLATE.md`（含基本信息、问题现象、根因分析、修复动作、验证结果、风险与后续）。
- 若 fix 关联某个 requirement，应在文档「基本信息」的「关联 Requirement」字段登记，并同步更新 requirement 的 fix 列表与 feature 追溯表。

## 4. 约束执行检查点

- [ ] fix 前是否已询问用户是否需要落盘 `docs/fix/` 文档？
- [ ] 用户同意落盘后，修复结果是否已同步写入 fix 文档（现象/根因/修复动作/验证结果）？
- [ ] 若关联 requirement，是否已更新 requirement 的 fix 列表与 feature 追溯表？
- [ ] 用户明确「不落盘 fix 文档」时，是否仅在回复中说明未落盘？
- [ ] fix 文档是否已回填「关联 Commit」（`<hash> <subject>`）？
