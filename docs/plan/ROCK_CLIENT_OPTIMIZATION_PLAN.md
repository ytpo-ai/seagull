# Plan: Rock 端三项优化（归档目录 / connector key 设置 / deepseek listing）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0273 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-b52e7e16-41ab-47c6-8699-55458888d747 |
| 状态 | done |
| 优先级 | medium |
| 创建日期 | 2026-11-27 |

## 2. 背景

Rock（ConnectorClient）员工工作台在本地运行时存在三处体验/架构问题：

1. 任务归档文件当前放在 `workspace/tasks/`（及 `projects/<projectId>/tasks/`）下，目录以显式 `tasks` 命名，与 `.rock` 等隐藏目录风格不一致，需改为 `.tasks`。
2. connector key 目前只能在首次 onboarding 向导中填写，之后无法在设置页修改更换，员工更换 key 需手动删除本地文件。
3. Rock 启动时基座 bundle 挂载的 `llm-deepseek-api-key` 会跟随官方 `/models` 做模型 listing，并触发「添加 deepseek 模型」引导提示；而 Rock 的 LLM 实际走 `seagull-cloud`，官方 deepseek 直连并非主链路。

## 3. 目标

1. 任务归档目录统一改为 `.tasks`，并在启动时把旧 `tasks/` 目录迁移到 `.tasks/`，保留历史归档。
2. 在 Rock 设置页新增 connector key 的查看/更换入口（复用 onboarding 的校验逻辑，破坏性操作二次确认）。
3. 抑制 deepseek 官方 provider 的模型 listing 网络请求与「添加 deepseek 模型」自动引导，保留 provider 本身。

## 4. 执行步骤

1. [ ] REQ-0158：`rock-workspace`/`rock-tasks` 中所有 `tasks` 目录片段改为 `.tasks`，并新增启动迁移（旧 `tasks/` → `.tasks/`）。
2. [ ] REQ-0159：`rock-onboarding` 补充读取掩码 key 的 Remote；新增「Connector」设置分区（`settings.section`）承载查看/更换 key。
3. [ ] REQ-0160：`rock-app` bundle 配置 `ui-settings-models.credentialOnboarding=false` 与 `llm-deepseek` 静态 `models`，抑制提示与 listing。
4. [ ] 逐项运行 rock 相关单测 + 类型检查（`pnpm run typecheck` / 相关 spec）。
5. [ ] Git 提交（`workspace/rock` 仓库）。
6. [ ] 更新 feature 追溯表，询问是否落盘开发总结。

## 5. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0158 | 任务归档目录 tasks → .tasks + 启动迁移 | [链接](../requirement/REQ-0158_ROCK_TASK_ARCHIVE_DOT_TASKS.md) | in-review |
| REQ-0159 | connector key 设置页可修改 | [链接](../requirement/REQ-0159_ROCK_CONNECTOR_KEY_SETTINGS_EDIT.md) | in-review |
| REQ-0160 | 抑制 deepseek 模型 listing 与添加模型提示 | [链接](../requirement/REQ-0160_ROCK_DEEPSEEK_LISTING_SUPPRESS.md) | in-review |

## 6. 关键影响点

- **后端**：`rock-workspace`（归档路径 + 迁移）、`rock-onboarding`（Remote）、`rock-app` bundle（composition）。
- **前端**：新增 connector key 设置分区（`rock-onboarding/src/client`）、`settings.section` 注册。
- **数据库**：无（本地 JSON 文件持久化）。
- **API**：`rockOnboarding` Remote 新增方法。
- **测试**：`rock-workspace/tests/workspace.spec.ts`、`rock-tasks/tests/work-records.spec.ts`、`rock-onboarding/tests/*`、`bundle/rock-app` 相关。

## 7. 风险与依赖

- 归档目录迁移需幂等且不覆盖已存在数据；`replay()` 扫描逻辑需与迁移后目录一致。
- connector key 更换是破坏性操作，需二次确认并触发 `seagull-identity` 重新同步。
- 抑制 listing 依赖 `llm-deepseek` 的「自定义 models → 不跟随 listing」语义；需确认不影响 assistant（走 `seagull-cloud`）与 `subagent-dsh-sdk`（子进程独立 profile）。

## 8. 备注

- 代码位于 `workspace/rock`（独立 git 仓库，分支 `rock/connector-client`）。
- 参考文档：`docs/feature/ROCK_ONBOARDING.md`、`docs/technical/ROCK_CONNECTOR_CLIENT_DSH_EXTENSION.MD`。
