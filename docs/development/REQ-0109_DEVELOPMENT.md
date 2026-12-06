# Development: REQ-0109_DEVELOPMENT

## 基本信息

| 字段 | 值 |
|------|-----|
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 关联 Requirement | [REQ-0109 skill 动态检索工具与端点](../requirement/REQ-0109_SKILL_RETRIEVAL_TOOL.md) |
| 关联 Plan | [ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN](../plan/ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN.md) |
| 状态 | 已完成（Rock 宿主机手动 boot 验证待执行） |

## 落地摘要

打通 skill 动态检索的「取全文」通道：Seagull 新增 bot 级取 skill 全文端点（connector-key 鉴权 + 绑定池校验）；Rock 新增 `@rock/rock-skill-get` 工具（`skill_get`），挂到 `assistant` preset，供专属助理按 slug 检索注入。

## 改动文件

| 文件 | 改动 |
|------|------|
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.ts` | 新增 `getSkillForBot()`（ownership + 绑定池校验） |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.controller.ts` | 新增 `GET /v1/bots/:agentBotId/skills/:slug` |
| `app/backend/apps/agents/src/modules/connectors/llm-proxy/llm-proxy.service.spec.ts` | 新增端点/校验测试 |
| `workspace/rock/packages/rock/rock-skill-get/` | 新增包：`skill_get` 工具（读 connector key + 助理身份 → 调 Seagull） |
| `workspace/rock/packages/bundle/rock-app/cordis.patch.yml` | `assistant` preset 挂 `tool-skill-get` |
| `workspace/rock/packages/bundle/rock-app/package.json` | 增加 `@rock/rock-skill-get` 依赖 |

## 验证

- [x] `pnpm run build:agents` 通过。
- [x] `npx jest llm-proxy.service.spec` 通过（含 getSkillForBot 用例）。
- [x] `npx tsc -b packages/rock/rock-skill-get/tsconfig.json` 通过。
- [x] `npx vitest run scripts/verify-cordis-config.spec.ts` 通过。
- [ ] Rock 宿主机手动 boot 验证（skill_get 取全文 + 越权拒绝）。
