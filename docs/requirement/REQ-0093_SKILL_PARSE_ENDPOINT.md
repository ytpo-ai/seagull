# Requirement: REQ-0093

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0093 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md)（Agent 技能绑定） |
| 所属 Plan | [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-19 |

## 2. 需求描述

### 2.1 背景

新增 skill 需支持从「本地文件 / 文件 url / 直接粘贴内容」三种来源解析 frontmatter，自动回填字段，避免手填 10+ 字段。后端已有 `SkillDocLoaderService`（`splitFrontmatter` + `parseYamlLike` + `toLoadedSkillDoc`）可复用，但当前仅用于 `docs/skill` 目录扫描（syncDocs），未暴露单次解析接口。

### 2.2 目标

1. 新增 `POST /skills/parse`，接受 `{ content? | filePath? | url? }`（三选一，后端校验至少一个）。
2. 复用 `SkillDocLoaderService` 解析，返回 `name` / `description` / `tags` / `content` / `metadata` / `category`（推断提示）/ `sourceHash`。
3. 修正 `version` 读取：优先 `frontmatter.version`，回退 `frontmatter.metadata.version`（现有解析器只读顶层 `version`，与实际文件约定不符）。
4. 安全防护：`filePath` 限定 workspace/skill 目录（防路径穿越/符号链接越界）；`url` 做 SSRF 防护（http/https 白名单、内网/回环 IP 拦截、超时、响应体大小上限）。

## 3. 验收条件

- [ ] `POST /skills/parse` 对 content / filePath / url 三种输入均返回正确解析字段与 `sourceHash`
- [ ] 三选一校验失败（缺参/多参冲突）返回明确业务错误
- [ ] `filePath` 越界路径被拒绝；`url` 内网/回环地址被拦截
- [ ] `metadata.version` 能被正确解析（回归 syncDocs 不回归）

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/backend/apps/agents/src/modules/skills/skill.controller.ts`（或 lifecycle controller） | 新增 `POST /skills/parse` |
| `app/backend/apps/agents/src/modules/skills/skill-doc-loader.service.ts` | 抽取可复用的「单内容解析」方法；修正 `metadata.version`；返回 `sourceHash` |
| DTO 校验 | `content`/`filePath`/`url` 三选一 |

## 5. Fix 记录

（暂无）
