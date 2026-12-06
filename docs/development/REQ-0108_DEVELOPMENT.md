# Development: REQ-0108_DEVELOPMENT

## 基本信息

| 字段 | 值 |
|------|-----|
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 关联 Requirement | [REQ-0108 专属助理 skill 分层 + 默认激活管理](../requirement/REQ-0108_ASSISTANT_SKILL_LAYERING.md) |
| 关联 Plan | [ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN](../plan/ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN.md) |
| 状态 | 已完成（Rock 宿主机手动 boot 验证待执行） |

## 落地摘要

把专属助理从「硬编码 onboarding 助手」升级为「配置驱动的分层 skill」：新增工作指导（默认激活）+ 检测编排 + 补齐 per-tool runner skill + onboarding todo list；Agent 增加 `defaultActiveSkillIds`；LLM Proxy 注入重构为「默认激活全文 + 绑定池摘要目录」；Agent 编辑页新增 skill 管理区块。

## 改动文件

| 文件 | 改动 |
|------|------|
| `docs/skill/rock-assistant-work-guidance.md` | 新增：通用人格 + 工具约定 + skill 检索协议 + 场景→skill 规则 |
| `docs/skill/rock-tool-detect.md` | 新增：检测编排（推荐命令 + 顺序） |
| `docs/skill/rock-runner-codex.md` / `rock-runner-pi.md` / `rock-runner-claude-code.md` | 新增：per-tool 检测/调试/安装 |
| `docs/skill/rock-onboarding.md` | 新增「todo list」段（用户动作清单） |
| `app/backend/apps/agents/src/schemas/agent.schema.ts` | 新增 `defaultActiveSkillIds: string[]` |
| `app/backend/src/shared/types.ts` | 同步 `Agent.defaultActiveSkillIds` |
| `app/backend/apps/agents/src/modules/agents/agent.service.ts` | create/update 归一化 + 子集校验；回执 skill 同步入默认激活 |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | 删硬编码 slug；`renderSkillBlock` 改为默认激活全文 + 目录摘要 |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.spec.ts` | 更新注入测试 |
| `app/frontend/src/types/index.ts` | `Agent.defaultActiveSkillIds` |
| `app/frontend/src/components/agents/EditAgentModal.tsx` | 新增「技能」Tab：绑定 + 默认激活 |

## 验证

- [x] `pnpm run build:agents` 通过。
- [x] `npx jest llm-proxy.service.spec` 通过（14 用例）。
- [x] `npx tsc --noEmit`（frontend）通过。
- [ ] Rock 宿主机手动 boot 验证（摘要目录注入 + 编辑页交互）。
