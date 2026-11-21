# Requirement: REQ-0108_ASSISTANT_SKILL_LAYERING

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0108 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md)（Rock / ConnectorClient） |
| 所属 Plan | [ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN](../plan/ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-review |
| 创建日期 | 2026-11-21 |
| 最后更新 | 2026-11-21 |

## 2. 需求描述

### 2.1 背景

专属助理 skill 现状「单一 + 硬编码」：唯一常驻 skill 是入职引导，检测方法内联在 Rock prompt 里，per-tool runner skill 存在但未注入；且没有「工作指导」默认 skill 与「默认激活」配置维度。

### 2.2 目标

1. 建立 skill 分层：
   - 新增 `rock-assistant-work-guidance`（默认激活：通用人格 + 工具约定 + 场景→skill 检索规则）。
   - 新增 `rock-tool-detect`（检测编排：推荐工具 + 检测顺序）。
   - 重构 `rock-runner-*`（拆掉与检测重复的「安装检测」段、统一命名、补齐 codex / pi / claude-code）。
   - `rock-onboarding` 增加结构化 todo list（用户动作清单）。
2. `Agent` 新增 `defaultActiveSkillIds`（⊆ `skills`），Agent 编辑页加「skill 管理」区块（绑定 + 默认激活勾选），替代 LLM Proxy 硬编码。
3. LLM Proxy 注入重构：删硬编码 `rock-onboarding-tool-install` slug，改为注入「默认激活 skill 全文 + 绑定 skill 摘要数组（slug/name/description/tags，不含全文）」。

### 2.3 验收条件

- [ ] 新增/重构的 skill 文档入库 `agent_skills`，slug 稳定、正文含约定内容。
- [ ] `Agent.defaultActiveSkillIds` 可读写，且恒为 `Agent.skills` 子集。
- [ ] Agent 编辑页可绑定 skill 并标记「默认激活」；不动 Skills 管理页。
- [ ] LLM Proxy 不再出现硬编码 slug；默认激活 skill 全文常驻注入，非默认激活 skill 只注入摘要（无全文）。

## 3. 技术方案摘要

- skill 文档：`docs/skill/rock-assistant-work-guidance.md` / `rock-tool-detect.md` 新增；`rock-runner-dsh.md` / `rock-runner-opencode.md` 重构；`rock-onboarding-tool-install.md` 加 todo list 段。
- 数据模型：`Agent.skills`（绑定池）保持 `string[]` 不变，新增 `defaultActiveSkillIds: string[]`。
- 注入：`llm-proxy.service.ts` `renderSkillBlock` 改为「按 defaultActive 注入全文 + 按 skills 注入摘要数组」，删除 `ONBOARDING_SKILL_SLUG` 常量。

### 影响范围

- **后端**：`agent.schema` / `agent.service` / `skill.service`（skill 入库） / `llm-proxy.service.ts`。
- **前端**：`pages/AgentDetail.tsx`（skill 管理区块）。
- **数据库**：`agents` 集合新增 `defaultActiveSkillIds`；`agent_skills` 新增/更新记录。
- **API**：Agent update 接口接收 `defaultActiveSkillIds`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0108_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 低风险字段方案：不动现有 `skills` 数组消费者，仅新增 `defaultActiveSkillIds`。
- 摘要数组需裁剪（不放正文），控制上下文。
