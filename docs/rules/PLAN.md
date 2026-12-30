# Plan 管理规范

`docs/plan/` 管理**计划方案**文档。每个 plan 对应一次方案设计/开发需求，向下拆解为 1~3 个 requirement。

## 1. 全局编号规则

- 所有 plan 使用**全局唯一编号** `PLAN-<NNNN>`（四位、按创建时间单调递增），**不再**用「文件名即标识」。
- 编号分配**优先走 seagull 编号工具** `builtin.work.number.reserve`（**流程钩子**，按调用方绑定项目原子分配，跨 workspace 唯一；**调用方式与参数见 `seagull-bot-rd-worker` skill**）。
- **无 seagull 工具时回退**：在 `main` 分支读取 `docs/plan/_INDEX.md` **当前最大全局编号**，取下一个可用编号（如 `PLAN-0294`），**立即登记一行（状态 draft）并 commit 到 main**（reservation，best-effort 防并行撞号）；随后从含该 reservation 的最新 main 切出 plan 分支。
- 编号作为 plan 的「内部编号」，登记在 `docs/plan/_INDEX.md` 与文档「基本信息」的「内部编号」字段；**文件命名保持不变**（`<PLAN_NAME>_PLAN.md`）。
- 严禁复用已占用编号或产生重复编号；编号一经分配即视为全局占用。

## 2. 执行模式与标准流程

### 2.1 执行模式（分段为标准）

seagull 任务由 rock 分发 agent 执行，`plan → requirement → development` 拆为两段：

| 阶段 | 内容 | Git 动作 |
|---|---|---|
| **plan → requirement** | 规划与拆解，输出 plan + requirement 文档 | 提交到 `PLAN-<NNNN>/...` plan 分支 |
| **development** | 单独 session 实现 | **触发标准 Git workflow**（同一 plan 分支 + worktree 隔离） |

- 「全流程」（一次走完）仅作为例外：用户明确要求且需求极小、可一次交付时使用。
- development 在独立 session 执行、不带 plan 会话上下文，plan 必须输出**文件级指导说明**（逐文件改动点 + 数据结构/接口契约 + 验收点，见 §3）。

### 2.2 标准流程（开始前 / 执行中 / 结束后）

**开始前**：

> 🔒 **功能设计必读**：先读 `docs/product/POSITIONING.md`（产品定位 + 「不做」3 条红线，尤其「不修改 Agent 执行器代码」）；涉及 bot 会话 / 身份 / 工具可用性 / 项目权限 / LLM 链路改造时，另读 `docs/architecture/ARCHITECTURE.md` §10「Bot 会话场景与身份能力」（三种会话场景 A/B/C + 全局/项目 bot 能力矩阵）。

1. 读取 `docs/rules/INDEX.md`，确认文档维护规则
2. 分配 plan 编号（见 §1：优先 `builtin.work.number.reserve`，用法见 `seagull-bot-rd-worker` skill；无工具回退 main 上 reservation），再切到 `PLAN-<NNNN>/...` plan 分支（见 `GIT_WORKFLOW.MD`）
3. 查阅 `docs/guide/`、`docs/technical/` 获取技术上下文
4. 定位对应 `docs/feature/` 2 级功能文档，判断本次是**新功能**（以 2级功能为标准）还是**旧功能优化**
5. 输出 plan（3-7 步 + 文件级指导说明），标注关键影响点与风险
6. 明确询问用户是否同意当前 plan，仅在用户同意后继续

**执行中**：
7. 更新 `docs/plan/` 文档（登记全局编号 `PLAN-<NNNN>`）
8. 拆解 requirement（1~3 个）：优先 `builtin.work.number.reserve`（用法见 skill）分配 `REQ-<NNNN>`，无工具回退 `_INDEX.md` max+1；创建 `docs/requirement/` 文档（`REQ-<NNNN>`）
9. 产品文档维护：
   - **新功能**：产出产品文档（`docs/product/`，描述如何设计到前端页面），并**询问是否生成 UI 文档**（`docs/product/ui/`）
   - **旧功能优化**：检查是否需要重新整理产品文档
10. commit plan + requirement 文档到 `PLAN-<NNNN>/...` plan 分支
11. 维护 dailylog（plan / requirement 环节执行后）
12. **任务派发（流程钩子）**：落盘 requirement 并 commit 后，**先把将创建的任务摘要（`title` / `description` / `assignee` / `groupSlug` / `skills` 等）呈现给用户并等待用户明确确认**；用户确认后，优先用 `builtin.work.task.create` 创建开发任务（**用户未确认前不得提交建任务**）；**无该工具时**，LLM 输出「开发任务执行 Prompt」（如「请参考相关文档要求，执行 REQ-<NNNN> 需求开发」）。「分段」模式到此为止；development 单独 session 执行，触发标准 Git workflow（主目录 checkout 回 main 后，对 plan 分支开 worktree，见 `GIT_WORKFLOW.MD`）

**结束后**：
13. 测试验收（见 `TECH_STACK.md`）
14. development 完成后，更新 feature 追溯表与 requirement 状态（`_INDEX.md` 状态 → `in-review`，待验收）
15. 验收（由「研发项目负责人」对照 plan 核验开发内容）：通过 → requirement `_INDEX.md` 状态 → `done`（plan 下所有 requirement 都 `done` 时 plan → `in-review`）；打回 → 任务 reprocess 回 in-progress，requirement 保持 `in-review`
16. 维护 dailylog（development 环节执行后）
17. 统一 commit（代码 + development + dailylog 文档一次提交）+ 分支收尾（见 `GIT_WORKFLOW.MD` §3）

## 3. Plan 输出要求

development 在独立 session 执行、不带 plan 会话上下文，因此 plan 必须输出**文件级指导说明**，让 development 无需重读代码即可开始：

- [ ] 先理解需求并拆解任务范围
- [ ] 输出 3-7 条可执行步骤（按顺序）
- [ ] **文件级指导说明**：列出涉及的具体文件（新增/修改），逐文件说明改动要点、关键数据结构/Schema/DTO/接口契约、验收点
- [ ] 标注关键影响点（如后端/API/前端/数据库/测试/文档）
- [ ] 如有风险或依赖，提前说明

### 3.1 create task 的 description 写法（目标 + 文档索引）

plan / requirement 的正文留在 `docs/`，任务派发工具 `builtin.work.task.create`（**流程钩子**）的 `description` **只写目标 + 文档索引**，不复制全文：

- **目标**（一句）+ **相关文档**（`docs/plan/XXX_PLAN.md`（`PLAN-<NNNN>`）、`docs/requirement/REQ-<NNNN>_XXX.md`、涉及的 `docs/feature/` 文档）
- **不写「范围要点 / 验收要点」段落**：范围与验收标准已在 requirement 文档中，`description` 不再重复，只保留「目标 + 相关文档」
- **禁止**把 plan / requirement 全文、逐文件改动表、代码片段粘进 `description`；篇幅控制在 ~6 行内
- 理由：执行 agent 开工时会按路径读 docs（唯一事实来源），描述只承担「目标 + 文档索引」，不做上下文搬运

## 4. 编码前确认要求

- [ ] 明确询问用户是否同意当前 plan
- [ ] plan 需达到「文件级指导说明」粒度（含逐文件改动点）后再提交用户确认
- [ ] 仅在用户明确回复同意后，先更新 `docs/plan/` 文档，再开始代码修改
- [ ] 若用户要求调整 plan，先更新 plan 并再次确认
- [ ] 创建开发任务前，先把任务摘要（`title` / `description` / `assignee` / `groupSlug` / `skills` 等）呈现给用户并等待确认

## 5. Plan 文档要求

- [ ] 一个 session 尽量维护一个 plan 文档（避免拆分为多个零散文档）
- [ ] 文档文件名应稳定、可追踪，并在后续开发总结中复用同名文件名
- [ ] 「基本信息」记录 `Agent Session`（必填，见「Session 信息获取」钩子）

## 6. 文件命名与模板

- 文件命名：`<PLAN_NAME>_PLAN.md`（如 `AGENT_MEMO_MCP_PLAN.md`），编号登记在文档「基本信息」的「内部编号」字段与 `docs/plan/_INDEX.md`。
- 文档模板：`docs/plan/_TEMPLATE.md`（含「内部编号」「所属 Feature」「Agent Name」「Agent Session」等基本信息字段）。
- requirement 拆解约定：详见 `docs/rules/REQUIREMENT.md`。

## 7. 约束执行检查点

- [ ] 新建 plan 前，是否已从 `docs/plan/_INDEX.md` 读取下一个全局编号并登记？
- [ ] plan 文档「基本信息」是否已填写「内部编号」？
- [ ] 是否已按 plan 拆解 requirement 并创建对应 `docs/requirement/` 文件？
- [ ] 是否已在对应 feature 文档的**需求追溯表**中登记？
