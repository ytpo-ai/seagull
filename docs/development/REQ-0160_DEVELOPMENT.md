# Development: REQ-0160_DEVELOPMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0160_DEVELOPMENT |
| 关联 Requirement | [REQ-0160 抑制 deepseek 模型 listing 与添加模型提示](../requirement/REQ-0160_ROCK_DEEPSEEK_LISTING_SUPPRESS.md) |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_CLIENT_OPTIMIZATION_PLAN](../plan/ROCK_CLIENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-b52e7e16-41ab-47c6-8699-55458888d747 |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

通过 `rock-app` bundle 的 patch 层抑制官方 DeepSeek 路由的模型 listing 与「添加 DeepSeek 模型」自动引导，同时**保留** `deepseek-official` provider：

- `llm-deepseek` 固定一个静态 `models` catalog（与内置 catalog 不同），使 `llm-deepseek-api-key` 的 `resolveAdapterOptions` 不再设置 `listing`，`discoverModels`/`connect` 走静态 catalog，不再请求 `https://api.deepseek.com/models`。
- `ui-settings-models` 设 `credentialOnboarding: false`，使 `DeepSeekOnboardingDialog` 的 `automatic` 为 false，首次使用不再自动弹出「添加模型」引导。

## 3. 代码改动点

### 后端 / 配置（`workspace/rock`）

| 文件 | 改动说明 |
|------|----------|
| `packages/bundle/rock-app/cordis.patch.yml` | 新增 `llm-deepseek` patch（静态 `models`，含注释说明）；新增 `ui-settings-models` patch（`credentialOnboarding: false`） |

### 前端 / 数据库 / Schema

无改动（纯 composition 配置）。

## 4. 验证结果

- [x] TypeCheck 通过：`rock-app`（bundle 配置，无 TS 编译面变更）
- [x] YAML patch 结构校验（新增 id-targeted 覆盖，仅替换 `config`，保留 `name`）
- 验证说明：listing 抑制依赖 `llm-deepseek` 的「自定义 models → 不跟随 listing」既有语义；未做端到端 boot 验证（需 `DEEPSEEK_API_KEY` 环境 + 启动 Rock 工作台观察日志）。`subagent-dsh-sdk` 子进程使用独立 `sdk` profile，不受本 patch 影响；assistant 已确认走 `seagull-cloud`（`session-controller` 中 `ROCK_ASSISTANT_PROVIDER = seagull-cloud`）。

## 5. 踩坑记录

- `llm-deepseek` 的 listing 由「官方 origin + 内置 catalog」共同决定，且**无显式开关**；唯一关闭方式是让 `models` 与内置 catalog 不同（`isBuiltInCatalog` 为 false）。固定 catalog 时给 `deepseek-flash` 补了一个 `description` 以打破 deep-equal，属有意为之。
- patch 层 `config` 会整体替换目标行的 `config`；好在 base 的 `llm-deepseek`/`ui-settings-models` 原本无 `config`，无需回述其它键。

## 6. 关联 Fix

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |
