# Requirement: REQ-0220_KEY_DISPLAY_LAST4

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0220 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [CONNECTOR_KEY_UX_OPTIMIZATION_PLAN](../plan/CONNECTOR_KEY_UX_OPTIMIZATION_PLAN.md) |
| 所属项目 | Seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | done |
| 创建日期 | 2026-12-11 |
| 最后更新 | 2026-12-11 |

## 2. 需求描述

### 2.1 背景

已创建的 key 在列表中以「前缀 + 前几位 + 省略号」展示（`sk-connector-12345678…`、`sk-proj-12345678…`），与主流「`sk-proj-****`（后四位）」格式不符，识别度低。

### 2.2 目标

Seagull 端 Project Key / Connector Key 展示统一按 `sk-{category}-{后四位}` 格式（如 `sk-proj-ab12`、`sk-connector-cd34`）。

### 2.3 验收条件

- [x] 新建 connector key 后 `keyPrefix === 'sk-connector-' + rawKey 后 4 位`
- [x] 新建 project key 后 `keyPrefix === 'sk-proj-' + rawKey 后 4 位`
- [x] PersonalCenter 列表行展示 `sk-connector-XXXX`，无多余省略号
- [x] ProjectDetail / RockManagement 已直接展示 `keyPrefix`，后端改动后自动生效

## 3. 技术方案摘要

- `connector-client.service.ts` 的 `buildKeyPrefix` 由 `${PREFIX}${body.slice(0, 8)}` 改为 `${PREFIX}${body.slice(-4)}`
- `projects.service.ts` 的 `generateApiKey` 由 `rawKey.slice(0, 16) + '...'` 改为 `` `sk-proj-${rawKey.slice(-4)}` ``
- `PersonalCenter.tsx` 去掉 `{client.keyPrefix}…` 末尾省略号

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/connectors/connector-client/connector-client.service.ts`、`app/backend/src/modules/projects/projects.service.ts`
- **前端**：`app/frontend/src/pages/PersonalCenter.tsx`
- **数据库**：无 Schema 变更（`keyPrefix` 为既有字段，仅新写入值变化）
- **API**：无接口变更

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0220_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 存量 key 明文不落库（仅存 `keyHash` + `keyPrefix`），无法回填后四位；新格式仅对改动后新建的 key 生效，默认接受「向前生效」，无需迁移脚本。
- 需求原编号 REQ-0215 与全局编号 `SEED_UPGRADE_NOTICE_PLAN` 的 REQ-0215 冲突，收尾时重新分配为 REQ-0220。
