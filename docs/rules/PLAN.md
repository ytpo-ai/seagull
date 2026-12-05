# Plan 管理规范

`docs/plan/` 管理**计划方案**文档。每个 plan 对应一次方案设计/开发需求，向下拆解为 1~3 个 requirement。

## 1. 全局编号规则

- 所有 plan 使用**全局唯一编号** `PLAN-<NNNN>`（四位、按创建时间单调递增），**不再**用「文件名即标识」。
- 新建 plan 前，必须先从 `docs/plan/INDEX.md` 读取**当前最大全局编号**，取下一个可用编号（如 `PLAN-0266`）并在该文件中登记。
- 编号作为 plan 的「内部编号」，登记在 `docs/plan/INDEX.md` 与文档「基本信息」的「内部编号」字段；**文件命名保持不变**（`<PLAN_NAME>_PLAN.md`）。
- 严禁复用已占用编号或产生重复编号；编号一经分配即视为全局占用。

## 2. 执行模式与标准流程

### 2.1 两种执行模式

| 模式 | 含义 | 适用场景 |
|---|---|---|
| **全流程** | plan → requirement → development 一次走完 | 需求明确、规模适中、可一次交付 |
| **分段** | 先 plan → requirement（仅规划与拆解），development 单独 session 实现 | 需求复杂、需先对齐方案再分批实现 |

### 2.2 标准流程（开始前 / 执行中 / 结束后）

**开始前**：
1. 读取 `docs/rules/INDEX.md`，确认文档维护规则
2. 查阅 `docs/guide/`、`docs/technical/` 获取技术上下文
3. 定位对应 `docs/feature/` 2 级功能文档
4. 输出 plan（3-7 步），标注关键影响点与风险
5. 明确询问用户是否同意当前 plan，仅在用户同意后继续

**执行中**：
6. 更新 `docs/plan/` 文档（登记全局编号 `PLAN-<NNNN>`）
7. 拆解 requirement（1~3 个），创建 `docs/requirement/` 文档（`REQ-<NNNN>`）
8. 创建 feature branch + worktree（见 `GIT_WORKFLOW.MD`）
9. 按 requirement 粒度执行开发（仅「全流程」模式在本阶段开发；「分段」模式到此为止，development 后续单独执行）

**结束后**：
10. 测试验收（见 `TEST_GUIDELINE.MD`）
11. Git 提交 + 分支收尾（见 `GIT_WORKFLOW.MD`）
12. 询问是否落盘开发总结到 `docs/development/`
13. 更新 feature 追溯表与 requirement 状态

## 3. Plan 输出要求

- [ ] 先理解需求并拆解任务范围
- [ ] 输出 3-7 条可执行步骤（按顺序）
- [ ] 标注关键影响点（如后端/API/前端/数据库/测试/文档）
- [ ] 如有风险或依赖，提前说明

## 4. 编码前确认要求

- [ ] 明确询问用户是否同意当前 plan
- [ ] 仅在用户明确回复同意后，先更新 `docs/plan/` 文档，再开始代码修改
- [ ] 若用户要求调整 plan，先更新 plan 并再次确认

## 5. Plan 文档要求

- [ ] 一个 session 尽量维护一个 plan 文档（避免拆分为多个零散文档）
- [ ] 文档文件名应稳定、可追踪，并在后续开发总结中复用同名文件名

## 6. 文件命名与模板

- 文件命名：`<PLAN_NAME>_PLAN.md`（如 `AGENT_MEMO_MCP_PLAN.md`），编号登记在文档「基本信息」的「内部编号」字段与 `docs/plan/INDEX.md`。
- 文档模板：`docs/plan/_TEMPLATE.md`（含「内部编号」「所属 Feature」「Agent Name」「Agent Session」等基本信息字段）。
- requirement 拆解约定：详见 `docs/rules/REQUIREMENT.md`。

## 7. 约束执行检查点

- [ ] 新建 plan 前，是否已从 `docs/plan/INDEX.md` 读取下一个全局编号并登记？
- [ ] plan 文档「基本信息」是否已填写「内部编号」？
- [ ] 是否已按 plan 拆解 requirement 并创建对应 `docs/requirement/` 文件？
- [ ] 是否已在对应 feature 文档的**需求追溯表**中登记？
