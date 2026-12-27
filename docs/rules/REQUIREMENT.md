# 需求文档管理规范

## 1. 定位

`docs/requirement/` 管理以 **issue/ticket** 粒度拆解的需求单元。每个 requirement 是一个可独立交付、可验收的工作项，对应一次开发（development）和零到多次修复（fix）。

## 2. 层级关系

```
feature (功能模块)
  └── plan (计划方案)           1 feature → N plan
        └── requirement (需求)  1 plan → 1~3 requirement
              ├── development   1 requirement → 1 development
              └── fix           1 requirement → N fix
```

### 2.1 Requirement 拆分判定规则

每个 requirement 对应一次完整的 `develop → review` 周期（= 一组 Agent session）。拆分过多会导致 plan 的执行碎片化，因此遵循以下判定标准：

**核心原则：只有"可独立验收"的子交付物才拆为独立 requirement。**

**跨项目/仓库强拆（1 requirement = 1 项目/仓库 = 1 开发任务）**：一个 requirement 只对应**一个项目/仓库**、只对应**一个开发任务**。若需求同时涉及多个项目/仓库（如 seagull 云端 + rock 本地工作台），必须拆成**多个独立 requirement**，每个 requirement 各自对应一个开发任务。反例（已纠正）：REQ-0272 曾把 seagull + rock 两个仓库的开发合在一个 requirement 里、又拆成两个开发任务——此后不再这样，跨仓库必须先拆需求。

如果 plan 中的多个步骤必须全部完成才能验收任何一个，则不拆，整体作为 1 个 requirement。

#### 判定矩阵

| 情况 | 判定 | 示例 |
|------|------|------|
| plan 的所有步骤是**一条链路**，环环相扣 | 不拆，1 plan → 1 req | "给 Agent 加一个新的运行时 hook"——schema/service/controller/前端一条线 |
| plan 涉及**多个独立模块**，各自可验收 | 拆，1 plan → N req | "消息中心支持飞书+钉钉+邮件三个渠道"——每个渠道独立可验收 |
| plan 有**前置基础 + 上层功能**，基础完成后可独立验证 | 拆为 2 个 req | "新建 MCP profile 数据模型（REQ-1），在此基础上实现治理页面（REQ-2）" |
| plan 步骤多但都服务于**同一个功能点** | 不拆 | "优化编排任务的 SSE 推送"——虽然改了多个文件，但都是同一件事 |
| plan 涉及**多个项目/仓库**（如 seagull + rock） | **强制拆**，每仓库 1 req | 跨仓库的「工具展示/编排」类需求，seagull 侧与 rock 侧各独立成 req |

#### 上限约束

- **1 plan 最多拆 3 个 requirement**
- 超过 3 个 → 说明 plan 本身粒度过大，应先拆分为多个 plan
- 通常情况（plan 不复杂）：**1 plan → 1 requirement**

```
plan 拆分决策树：
  └── plan 中是否存在可独立验收的子交付物？
        ├── 否 → 1 plan → 1 requirement
        └── 是 → 独立子交付物有几个？
              ├── ≤ 3 个 → 1 plan → N requirement
              └── > 3 个 → plan 粒度过大，先拆分 plan
```

## 全局编号规则

- 所有 requirement 使用**全局唯一编号** `REQ-<NNNN>`（四位、全局单调递增），**不再**按模块或 plan 内部自增。
- 编号分配**优先走 seagull 编号工具** `builtin.work.number.reserve`（**流程钩子**，按调用方绑定项目原子分配，跨 workspace 唯一）。**调用必须带 `init`**（= `docs/requirement/_INDEX.md` 当前 max + 1，即下一个可用编号），传 `init` 返回 `init`；详见 `GIT_WORKFLOW.MD` §1.2 与 `seagull-bot-rd-worker` skill。
- **无 seagull 工具时回退**：从 `docs/requirement/_INDEX.md` 读取**当前最大全局编号**，取下一个可用编号（如 `REQ-0222`）并在该文件中登记（best-effort，可能撞号，merge / review 时兜底去重）。
- 文件命名：requirement 为 `REQ-<NNNN>_<BRIEF>.md`，development 为 `REQ-<NNNN>_DEVELOPMENT.md`。
- 严禁复用已占用编号或产生重复编号；编号一经分配即视为全局占用。

## 3. 文件命名规范

```
REQ-<NNNN>_<BRIEF>.md
```

- `<NNNN>`：**全局唯一**的四位编号，从 `docs/requirement/_INDEX.md` 读取下一个可用编号（全局单调递增），严禁按模块/plan 内部自增
- `<BRIEF>`：需求简述，大写 + 下划线，3-5 个词
- development 文档命名：`REQ-<NNNN>_DEVELOPMENT.md`

### 示例

```
REQ-0021_PROJECT_FEATURE_GROUNDING.md
REQ-0022_SKILL_LIFECYCLE.md
REQ-0024_ROCK_LOCAL_LOOP.md
```

## 4. 关联约定

### 4.1 上游关联

每个 requirement 文档必须注明：
- **所属 feature**：指向 `docs/feature/<MODULE>.md`
- **所属 plan**：指向 `docs/plan/<PLAN_NAME>.md`
- **需求管理 ID**（可选）：工程智能需求管理系统中的需求 ID，用于文档与系统双向追溯

### 4.2 下游关联

每个 requirement 文档中维护：
- **development 文档**：指向 `docs/development/REQ-<NNNN>_DEVELOPMENT.md`
- **fix 文档列表**：指向 `docs/fix/` 下的修复记录

### 4.3 Session 关联

- **Agent Session**（必填）：记录产出该需求的 Agent 会话标识，便于回溯讨论上下文；见「Session 信息获取」钩子

## 5. 文档内容要求

详见 `docs/requirement/_TEMPLATE.md`。核心结构：
1. 基本信息（关联 feature/plan/需求管理 ID/session）
2. 需求描述（背景、目标、验收条件）
3. 技术方案摘要（或引用 technical 文档）
4. 交付物与追溯（development + fix 列表）
5. 状态跟踪

## 6. 与其他文档的关系

| 文档类型 | 关系 | 说明 |
|----------|------|------|
| `feature` | 上游 | requirement 是 feature 下某个 plan 的具体拆解 |
| `plan` | 上游 | requirement 从 plan 中派生，plan 中列出所有 requirement |
| `development` | 下游 | 一个 requirement 对应一个 development 记录 |
| `fix` | 下游 | 一个 requirement 可关联多个 fix 记录 |
| `technical` | 引用 | requirement 可引用 technical 文档作为技术方案 |
| `dailylog` | 隔离 | dailylog 不引用 requirement，仅记录工作日志 |

## 7. 状态定义

| 状态 | 含义 |
|------|------|
| `draft` | 需求草稿，尚未开始 |
| `in-progress` | 开发中 |
| `in-review` | 开发完成，待验收 |
| `done` | 已验收交付 |
| `blocked` | 被阻塞，需说明原因 |

> 状态流转（REQ-0273 起）：`draft → in-progress → in-review → done`。development 完成后置 `in-review`（不再直接 `done`）；由「研发项目负责人」验收通过后置 `done`；plan 下所有 requirement 都 `done` 时 plan 置 `in-review`。

## 8. 约束执行检查点

- [ ] 新建 requirement 时，是否已在对应 feature 文档的追溯表中登记？
- [ ] 新建 requirement 时，是否已在对应 plan 文档中关联？
- [ ] development 完成后，是否已把 requirement 状态置为 `in-review`（不是 `done`）？
- [ ] 验收（研发项目负责人）通过后，是否已把 requirement 状态置为 `done`、plan 下全 done 时置 plan `in-review`？
- [ ] fix 完成后，是否已在 requirement 的 fix 列表中追加？
