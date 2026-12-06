# Requirement: REQ-0094

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0094 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md)（Agent 技能绑定） |
| 所属 Plan | [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-19 |

## 2. 需求描述

### 2.1 背景

Skill 早期设计的字段中，`sourceType` / `sourceUrl` / `repoId` / `provider` / `version` / `confidenceScore` / `usageCount` / `discoveredBy` / `lastVerifiedAt` 仅存储、无运行时作用。运行时实际消费 `name`/`description`/`category`/`tags`/`content`/`status`/`promptTemplateRef`（见 `agent-executor.service.ts:2453`、`2456-2463`、`2233-2244`、`2534`）。前端创建/编辑表单暴露这些死字段，徒增心智负担。

### 2.2 目标

1. 前端表单收敛为 `name` / `description` / `category` / `tags` / `projectId` / `status` / `content` + 只读 `metadata`。
2. 后端 schema + MCP 工具下线死字段；唯一索引 `slug+provider+version` → `slug`。
3. 前端类型与服务同步精简。
4. 新增 `projectId` 字段：空/缺省 = 全局 skill，有值 = 项目专属 skill（区分项目与全局）。

## 3. 验收条件

- [ ] 前端创建/编辑表单不再出现 `sourceType`/`sourceUrl`/`provider`/`version`/`confidenceScore`/`discoveredBy`
- [ ] 后端 schema 移除死字段 + 唯一索引改为 `slug`（历史数据兼容，含迁移脚本）
- [ ] MCP 工具（`agent-skill-tool-handler` + `builtin-tool-catalog`）不再读写/暴露死字段
- [ ] 新增 `projectId` 字段：schema + service + controller + doc-loader + 前端表单/筛选/列表「项目」列；空=全局、有值=项目专属
- [ ] 运行时 skill 加载（`status ∈ {active, experimental}`）不受影响

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/apps/agents/src/schemas/agent-skill.schema.ts` | 下线死字段 + 唯一索引调整 + 新增 `projectId`（indexed） |
| `app/backend/apps/agents/src/modules/skills/skill.service.ts` | create/update/upsert 移除死字段；新增 `projectId` 写入 + 编辑清空用 `$unset` + 查询过滤（`$and`） |
| `app/backend/apps/agents/src/modules/skills/skill-doc-loader.service.ts` | `LoadedSkillDoc` 移除死字段 + 新增 `projectId` 解析 |
| `app/backend/apps/agents/src/modules/skills/skill-synthesis.service.ts` | 移除死字段写入 |
| `app/backend/apps/agents/src/modules/skills/skill.controller.ts` | DTO/query 移除死字段 + 新增 `projectId` |
| `app/backend/apps/agents/src/modules/tools/builtin/agent-skill-tool-handler.service.ts` + `builtin-tool-catalog.ts` | 移除死字段读写与参数 schema |
| `app/frontend/src/types/index.ts` + `app/frontend/src/services/skillService.ts` | 类型/payload 精简 + 新增 `projectId` |
| `app/frontend/src/pages/Skills.tsx` | 表单字段收敛 + 新增项目字段（表单/筛选/列表「项目」列） |

## 5. Fix 记录

（暂无）
