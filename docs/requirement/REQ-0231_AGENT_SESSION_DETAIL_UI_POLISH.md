# Requirement: REQ-0231_AGENT_SESSION_DETAIL_UI_POLISH

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0231 |
| 所属 Feature | [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md) |
| 所属 Plan | [AGENT_SESSION_DETAIL_REDESIGN_PLAN](../plan/AGENT_SESSION_DETAIL_REDESIGN_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | B0005（lead） |
| Agent Session | session-5216f945-a6b7-47d8-8aee-f6a6ffea167c |
| 关联 Commit | `c685ef0e docs(plan): PLAN-0297 enhance + REQ-0231 二轮 UI 优化`；`97eb51c6 feat(frontend): Agent 会话详情二轮 UI 优化（REQ-0231）` |
| 状态 | done |
| 创建日期 | 2026-12-13 |
| 最后更新 | 2026-12-13 |

## 2. 需求描述

### 2.1 背景

REQ-0230 三 Tab 重构已完成，但用户反馈 UI 效果一般，提出 8 点二轮 UI 优化。

### 2.2 目标

按用户反馈打磨 Session 详情 UI（文案、会话 ID、筛选、汇总条、折叠、抽屉宽度）。

### 2.3 验收条件

- [ ] 用户可见的 `Session` 文案统一改为中文「会话」（标题/placeholder/空态/错误态/aria-label），代码标识符不动。
- [ ] 会话 ID 恢复为**独立一行**（全量 ID + 复制按钮）；抽屉 header 移除「详情 ID」。
- [ ] 筛选区保留「关键字搜索 / 会话 ID / 清除」；「仅看 LLM Proxy」改为「来源」下拉筛选项。
- [ ] 汇总条不再每项一个标签：计数合并为「X 轮 · Y 步 · Z 次工具」，用量合并为「N Tok · X% 缓存命中」；token 使用细节（输入/输出/推理/缓存读/缓存写/合计）独立显示。
- [ ] 对话 Tab 用户信息背景色变淡，加高度限制，超出滚动查看。
- [ ] 「思考」默认折叠（与工具一致），点击查看内容，高度限制 + 超出滚动。
- [ ] LLM 回复内容无边框（去掉气泡外壳，纯 markdown 文本）。
- [ ] 会话详情抽屉加宽到页面 2/3 宽度。

## 3. 技术方案摘要

纯前端 UI 调整，无后端/API/数据库改动。文件级改动见 [plan §10](../plan/AGENT_SESSION_DETAIL_REDESIGN_PLAN.md#10-二轮-ui-优化enhance)。

### 影响范围

- **后端**：无
- **前端**：`SessionDrawer.tsx` / `SessionTab.tsx` / `SessionDetailPanel.tsx` / `ConversationView.tsx` / `TrajectoryView.tsx` / `SessionDetailPage.tsx` / `AgentDetail.tsx` / `derive.ts`；新增 `session/ReasoningRow.tsx`
- **数据库**：无
- **API**：无

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0231_DEVELOPMENT.md) | 已创建 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 汇总条 token 细节需要 `SessionSummary.reasoningTokens`（`derive.ts` 已计算、未暴露，需补字段）。
- UI 设计文档同步更新：`docs/product/ui/AGENT_SESSION_DETAIL.md`。
