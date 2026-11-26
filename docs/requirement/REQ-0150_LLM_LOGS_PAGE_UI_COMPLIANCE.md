# Requirement: REQ-0150_LLM_LOGS_PAGE_UI_COMPLIANCE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0150 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Seagull / LLM Proxy / 可观测） |
| 所属 Plan | [LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN](../plan/LLM_LOGS_PAGE_UI_COMPLIANCE_PLAN.md) |
| 需求管理 ID | — |
| Agent Name | dsh |
| Agent Session | session-9573a4cd-f105-45bb-aa7f-eb804625e654 |
| 状态 | in-progress |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

现有 `LlmLogs.tsx` 存在：员工/Rock 筛选为手填 id、Bot 为纯关键词输入；员工/Rock 归属字段在列表缺失；10 列超宽无排序；硬编码色值、裸原生控件、四态不完整。

### 2.2 目标

按 `docs/rules/UI.md` 重构 LLM 日志页：

1. 筛选控件：员工 `Select`、Bot `SearchableSelect`（select + 搜索）、Rock 按 connector name `Select`；`model`/`sessionId` 统一 `Input` + 防抖；加「搜索 + 重置」按钮。
2. 列表列合并并对齐筛选字段（所有支持筛选的字段必须在列表可见）：
   - 用户 + Rock 合并一列（员工 name + Rock name，id 副文本）
   - 模型 + 协议合并一列
   - 会话 ID（rockSessionId + toolSessionId）一列
   - Tokens + 成本 + 缓存命中一列
3. 表头排序（时间/耗时/Tokens/成本）。
4. 视觉合规：语义色 + `Input`/`Select`/`Button`/`Badge`/`SearchableSelect`，暗色主题可用。
5. 四态齐全：加载态、空态（引导文案）、错误态（真实信息 + 重试）、权限态（403 区分）。

### 2.3 验收条件

- [ ] 员工/Bot/Rock 均为下拉（Bot 可搜索），无手填 id 输入框；`model`/`sessionId` 输入有防抖。
- [ ] 有「搜索」+「重置」按钮。
- [ ] 所有筛选字段（时间/Bot/员工/Rock/模型/协议/来源/会话ID/结果）在列表均有对应列。
- [ ] 列表按「用户+Rock / 模型+协议 / 会话ID / Tokens+成本+缓存命中」合并。
- [ ] 表头可切换排序（时间/耗时/Tokens/成本）。
- [ ] 无硬编码色值，状态徽标复用 `Badge`；暗色主题正常。
- [ ] 空态有引导、错误态有重试、权限态（403）明确提示。
- [ ] UI.md 已新增「筛选字段必须在列表展示」规则。

## 3. 技术方案摘要

- `llmLogService.ts`：`LlmLogQuery` 增 `sort`；`LlmLogItem` 增 `employeeName?`/`connectorName?`。
- `LlmLogs.tsx` 重构：筛选区复用 `Input`/`Select`/`SearchableSelect`；选项加载自 `employeeService.getEmployeesByOrganization()`、`agentService.getAgents()`、`connectorService.listRocks()`；文本输入 300ms 防抖；表格列合并 + 排序；四态渲染。

### 影响范围

- **前端**：`services/llmLogService.ts`、`pages/LlmLogs.tsx`。
- **文档**：`docs/rules/UI.md`（已更新，本 plan 步骤 1）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0150_DEVELOPMENT.md) | 开发完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 依赖 REQ-0149 后端返回 `employeeName`/`connectorName` 与 `sort` 参数。
- Bot 下拉数据源 `GET /agents`（`agentBotId` 与 agent `id` 同源），日志中失配的 bot 回退显示原始 id 副文本。
