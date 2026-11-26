# Plan: LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0268（全局唯一编号，从 `docs/plan/INDEX.md` 读取下一个） |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Seagull / LLM Proxy / 可观测） |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | session-9573a4cd-f105-45bb-aa7f-eb804625e654 |
| 状态 | approved |
| 优先级 | high |
| 创建日期 | 2026-11-27 |

## 2. 背景

REQ-0136 已落地「LLM 日志」页（`llm_log` 落库 + `GET /api/llm-logs` + `/llm-logs` 查询页），但经 `docs/rules/UI.md` 检测，该页存在多处「反偷懒清单」级违规：

1. 员工 / Rock 实例筛选为**手填 id 输入框**（§5.2.7 该下拉的地方手填 id），Bot 为纯关键词输入。
2. 员工 / Rock 归属字段**在列表完全缺失**（§5.1.6），用户筛了一个列表里看不到的字段。
3. 10 列表格超宽横向滚动，且无排序能力（§1.3 / §2）。
4. 硬编码色值，暗色主题失效（§5.6.21）；裸手写原生控件未复用组件库（§5.2.9 / §7）。
5. 空态无引导、错误态无重试/无真实信息、权限态未区分（§4.4 / §5.4）。

本次按新需求重做该页 UI/交互，并沉淀一条新规则进 `UI.md`。

## 3. 目标

1. 筛选控件改造：员工 `Select`、Bot `SearchableSelect`（select + 搜索）、Rock 按 connector name `Select`。
2. 列表列合并并对齐筛选字段：用户+Rock、模型+协议、会话 ID、Tokens+成本+缓存命中。
3. 补齐排序、搜索/重置 + 输入防抖、四态（loading/empty/error/permission）。
4. 视觉合规：语义色 + 统一组件，暗色主题可用。
5. 新增 UI.md 规则：**「所有支持筛选的字段一定要在列表展示」**。

## 4. 执行步骤

1. [x] **UI.md 规范增补**：§5.1 新增「禁止筛选字段不在列表可见」、§1 补「筛选字段与列表列对齐」、§8 检查点同步追加。
2. [x] **后端查询增强（REQ-0149）**：`llm-log.service.ts` 返回补 `employeeName`/`connectorName`（批量回填，避免 N+1），新增 `sort` 排序参数；`llm-log.module.ts` 注册 `Employee`/`Agent`/`ConnectorClient` schema。
3. [x] **前端筛选控件改造（REQ-0150）**：员工/Bot/Rock 改下拉，`model`/`sessionId` 用统一 `Input` + 防抖，加「搜索 + 重置」。
4. [x] **前端列合并 + 排序（REQ-0150）**：按「用户+Rock / 模型+协议 / 会话ID / Tokens+成本+缓存命中」合并为 9 列；加排序下拉。
5. [x] **前端视觉合规 + 四态（REQ-0150）**：语义色 + `Input`/`Select`/`Button`/`Badge`/`SearchableSelect`，补齐空态引导/错误重试/权限态。
6. [x] **验证与文档**：前端 lint/build、后端 lint；更新 feature 追溯表 + development 记录；Git 提交。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0149 | LLM 日志查询增强（name 回填 + sort 排序） | [REQ-0149_LLM_LOG_QUERY_ENRICHMENT](../requirement/REQ-0149_LLM_LOG_QUERY_ENRICHMENT.md) | in-progress |
| REQ-0150 | LLM 日志页 UI 合规重构 + UI.md 规则 | [REQ-0150_LLM_LOGS_PAGE_UI_COMPLIANCE](../requirement/REQ-0150_LLM_LOGS_PAGE_UI_COMPLIANCE.md) | in-progress |

## 6. 关键影响点

- **后端（agents）**：`modules/llm-logs/llm-log.service.ts`（name 回填 + sort）、`llm-log.module.ts`（注册 schema）。
- **前端**：`services/llmLogService.ts`（类型）、`pages/LlmLogs.tsx`（重构）。
- **文档**：`docs/rules/UI.md`（规则）、`docs/feature/CONNECTOR.md`（追溯）、`docs/development/`（记录）。
- **API**：`GET /api/llm-logs` 返回新增 `employeeName`/`connectorName`，新增 `sort` 参数（向后兼容，缺省 timestamp 倒序）。

## 7. 风险与依赖

- **name 回填性能**：本次返回条数 ≤200/页，批量 `$in` 查询无 N+1；`employeeId`/`connectorClientId` 缺失时回退显示 id。
- **bot 数据源一致性**：Bot 下拉复用 `GET /agents`（`agentBotId` 与 agent `id` 同源）；若存在日志中的 bot 不在 agents 表，回退显示原始 id（列表已展示 id 副文本）。
- **Rock 全量列表**：`GET /connectors/clients/all` 默认分页，select 需取全量（增大 pageSize 或复用去重），避免漏项。
- **排序边界**：`tokens.total` 为嵌套字段，Mongo 排序用 `'tokens.total'`；无值记录排最后。

## 8. 备注

- 本 plan 为 REQ-0136（LLM 日志页初版，PLAN-0261）的**UI/交互合规迭代**，复用其 schema/埋点/端点，仅增强查询返回与前端展示。
