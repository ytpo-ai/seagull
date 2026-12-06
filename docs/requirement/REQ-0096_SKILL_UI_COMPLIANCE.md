# Requirement: REQ-0096

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0096 |
| 所属 Feature | [AGENT_SKILL](../feature/AGENT_SKILL.md)（Agent 技能绑定） |
| 所属 Plan | [SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN](../plan/SKILL_MANAGEMENT_UI_COMPLIANCE_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |
| 状态 | draft |
| 创建日期 | 2026-11-19 |

## 2. 需求描述

### 2.1 背景

重构前的 `Skills.tsx` 存在 `docs/rules/UI.md` 硬违规：`window.confirm` 删除、`alert` 反馈、硬编码色值、状态徽标无语义色、`candidate` 枚举缺失、卡片承载同构字段、缺排序/时间字段、缺四态与错误反馈。

但本 Plan 的字段收敛（REQ-0094）与创建体验重构（REQ-0095）会**大幅重构该页面**，重构前的审计结论可能不再适用。因此本需求不把旧审计清单当作硬性实现清单，而是要求**执行时以重构后页面的实际状态重新走一遍 UI.md 审计**，按实际发现修复。

### 2.2 目标

1. 重构后的 Skill 管理页整体满足 `docs/rules/UI.md` 规范。
2. 执行前先对重构后页面重新审计（§5/§6/§7 检查点 + §8 自查清单），以实际状态为准，旧清单仅作参考。

### 2.3 参考清单（执行时重审计，非硬性套用）

以下为重构前审计出的问题点，重构后需逐条确认是否仍存在、是否存在新问题：

- [ ] 交互合规：删除确认用 `ConfirmDialog(variant="danger")`；无 `window.confirm` / `alert`；提交 pending 禁用 + 失败可见错误
- [ ] `candidate` 状态枚举 + 中文标签 + 状态语义色（active=绿 / experimental=黄 / deprecated=灰 / disabled=红 / candidate=信息蓝）
- [ ] 语义色 token（`bg-card`/`text-foreground`/`text-muted-foreground`/`border-border`/`bg-muted`/`destructive`/`success`/`warning`/`info`），无硬编码色值，暗色主题可用
- [ ] 列表表格化（3~6 关键列）+ 排序 + 时间字段 + 行内操作收敛（≤3 或折叠「更多」）
- [ ] 四态覆盖：loading / empty（含「点击右上角新增」引导）/ error（含重试）/ permission
- [ ] 控件复用 `ui/*` 组件；`sourceType` 等下拉项本地化（若仍展示）

## 3. 验收条件

- [ ] 对重构后页面重新审计，`docs/rules/UI.md` §5/§6/§7 检查点通过
- [ ] 无 `window.confirm` / `alert` / 硬编码色值 / 原生控件拼界面
- [ ] 四态齐备、分页/搜索/筛选/排序齐备
- [ ] 状态/枚举映射可读标签 + 语义色，无英文枚举直显

## 4. 实现要点

| 文件 | 改动 |
|------|------|
| `app/frontend/src/pages/Skills.tsx` | 按重构后实际状态整改（交互合规/语义色/列表/四态） |
| `app/frontend/src/types/index.ts` | `Skill.status` 补 `candidate`（如未在 REQ-0094 覆盖） |

## 5. Fix 记录

（暂无）
