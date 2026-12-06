# Requirement: REQ-0095

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0095 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md)（Agent 技能绑定） |
| 所属 Plan | [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-19 |

## 2. 需求描述

### 2.1 背景

新增 skill 目前是单一弹窗、10+ 字段手填。期望改为「两步向导 + 左右分栏」，数据源四选一，自动解析可解析字段，用户只补无法解析字段。

### 2.2 目标

1. 第一步选数据编辑方式（四选一）：本地文件 / 文件 url / prompt 库 / 直接编辑。
2. 第二步左右分栏：左栏 = 文档编辑（content 正文）；右栏 = 字段编辑（`name`/`description`/`category`/`tags`/`status`，默认 `active`），右栏从左栏解析回填。
3. prompt 库来源：选 `scene + role` 取已发布模板 `content` **快照复制**（之后不随模板更新）；**不写 `promptTemplateRef`**；右栏字段手动填。
4. 源 hash 埋点：三类导入来源写 `metadata.importedFrom = { source, path?/url?/scene?/role?, sourceHash, importedAt }`；「直接编辑」不记录；「检测更新」本次不实现。

## 3. 验收条件

- [ ] 四数据源入口齐备，切换流畅
- [ ] 本地文件/url 导入后左栏预填正文、右栏自动回填可解析字段
- [ ] prompt 库导入：快照 content、记录源 hash、不写 `promptTemplateRef`、右栏手动填
- [ ] 源 hash 三类来源统一写入 `metadata.importedFrom`
- [ ] 无法解析的 `category`/`status` 可手动补充，`status` 默认 `active`

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/frontend/src/pages/Skills.tsx` | 新增向导（两步 + 分栏）替换 `SkillFormModal` |
| `app/frontend/src/services/skillService.ts` | 新增 `parseSkillDoc`；create 写 `metadata.importedFrom` |
| `app/frontend/src/services/promptRegistryService.ts` | prompt 库数据源复用 `listTemplateFilters`/`listTemplates`/`getTemplateById` |

## 5. Fix 记录

（暂无）
