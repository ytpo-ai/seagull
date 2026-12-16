# Requirement: REQ-0239_PROJECT_CREDENTIAL_AND_SEAGULL_DIR

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0239 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | dsh |
| Agent Session | session-a707147b-6dc9-453b-ba53-87ea8833b1d3 |
| 关联 Commit | `cb50d366` docs(plan): PLAN-0301 项目专属 bot 权限（工作目录 token 门禁） |
| 状态 | done |
| 创建日期 | 2026-12-16 |
| 最后更新 | 2026-12-16 |

## 2. 需求描述

### 2.1 背景

项目专属 bot 需要一枚「项目 bot-auth-key」作为 token 派生的根密钥。key 由云端项目持有（可集中轮换），经 connector 同步给 Rock；Rock「启用」项目后把 key + 项目信息写入项目目录 `.seagull/project.json`，并借机把任务归档目录 `.tasks` 迁移为 `.seagull/tasks`。

### 2.2 目标

- 云端 `Project` 具备 `botAuthKey`（secret），可生成/轮换，普通接口不回显。
- Rock 项目可启用/停用/重置密钥；启用时写 `.seagull/project.json`。
- 任务归档目录统一到 `.seagull/tasks`，旧 `.tasks`/`tasks` 幂等迁移。

### 2.3 验收条件

- [x] `Project` 新增 `botAuthKey`，`GET /projects` 响应不含该字段。
- [x] connector `GET /v1/connectors/gateway/projects?employeeId=` 返回员工可见项目的 `botAuthKey`。
- [x] Rock `enableProject` 后 `<projectDir>/.seagull/project.json` 就位（含 projectId/slug/name/seagullBaseUrl/botAuthKey），且 `.seagull/` 进 gitignore。
- [x] `disableProject` / `rotateBotAuthKey` 生效（状态持久化、旧 key 失效）。
- [x] `resolveTaskPath` / 归档扫描改走 `.seagull/tasks`，旧目录迁移幂等、历史保留。

## 3. 技术方案摘要

详见 plan §5.2 的文件级指导表。要点：

- `botAuthKey` 用 `sk-proj-` 前缀随机串；schema `select: false`，service 用 `toProjectResponse` 剔除。
- 内部取 key 走独立方法 `getBotAuthKeys(ids)`，避免污染通用 `/projects` 响应；connector `pollProjects` 组装 `{ id, name, slug, botAuthKey }`。
- Rock 侧 activation 状态落 `.rock/project-activations.json`（独立于 `projects.json`，避免被 `syncProjects` 覆盖）。
- `.seagull/project.json` schemaVersion 起步为 1；写入用临时文件 + rename 原子替换；权限 0600；绝不打印 key。

### 影响范围

- **后端**：`project.schema.ts`、`projects.service.ts`、`project.dto.ts`、`internal-api-client.service.ts`、`connector-gateway.service.ts`。
- **Rock**：`rock-project-manager`（types/projects/index）、`rock-workspace`（service）、`rock-tasks/work-records.ts`。
- **数据库**：`projects` 集合新增 `botAuthKey` 字段（存量项目懒生成或迁移脚本补齐）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0239_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- key 是 bearer secret：gitignore、0600、不进日志/任务归档。
- `.seagull` 目录同时承载 tasks 与 project.json，需在项目 `.gitignore` 加入 `.seagull/`（Rock 启用时兜底写入）。
- enhance（2026-12-16）：Rock 项目管理控制台（`rock-project-manager` client）已补充「启用 / 停用 / 重置密钥」UI 入口（commit `ea7f40c63e`），补齐 plan §5.2 中未覆盖的前端入口。
