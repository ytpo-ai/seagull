# Requirement: REQ-0160_ROCK_DEEPSEEK_LISTING_SUPPRESS

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0160 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属 Plan | [ROCK_CLIENT_OPTIMIZATION_PLAN](../plan/ROCK_CLIENT_OPTIMIZATION_PLAN.md) |
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session | session-b52e7e16-41ab-47c6-8699-55458888d747 |
| 状态 | in-review |
| 创建日期 | 2026-11-27 |
| 最后更新 | 2026-11-27 |

## 2. 需求描述

### 2.1 背景

Rock 基座 bundle 挂载的 `llm-deepseek-api-key`（provider `deepseek-official`）在「官方 origin + 内置 catalog」时跟随 `https://api.deepseek.com/models` 做模型 listing，并在首次使用「无凭据」时弹出「添加 deepseek 模型」引导（`ui-settings-models` 的 `settings.onboarding` 步骤 `deepseek-official`）。Rock 的 LLM 实际走 `seagull-cloud`，该 listing 与提示非主链路所需。

### 2.2 目标

抑制 deepseek 官方 provider 的模型 listing 网络请求与「添加 deepseek 模型」自动引导，保留 provider 本身（供 `subagent-dsh-sdk` 子进程及有直连需求的场景使用）。

### 2.3 验收条件

- [ ] 启动/打开 Models 页不再触发 `[llm-deepseek-api-key] model listing from ...` 网络请求。
- [ ] 不再自动弹出「添加 deepseek 模型」引导（`DeepSeekOnboardingDialog`）。
- [ ] `deepseek-official` provider 仍在 `listConfigurableProviders`/Models 页可见（未被移除）。

## 3. 技术方案摘要

在 `packages/bundle/rock-app/cordis.patch.yml` 增补两处 patch：

1. `ui-settings-models` → `config.credentialOnboarding: false`（抑制自动「添加模型」引导；其 `DeepSeekOnboardingDialog` 的 `automatic` 为 false 即 `complete()`）。
2. `llm-deepseek` → `config.models` 设为静态 catalog（与内置 catalog 不同，使 `resolveAdapterOptions` 的 `listing` 为 undefined，`discoverModels`/`connect` 走静态 catalog 而不再请求 `/models`）。

### 影响范围

- **后端**：`packages/bundle/rock-app/cordis.patch.yml`（composition）。
- **前端**：无（`ui-settings-models` 配置生效）。
- **数据库**：无。
- **API**：无。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0160_DEVELOPMENT.md) | 已完成 |

## 5. 备注

- 该方案保留 provider，符合「仅抑制提示与 listing」的产品决策。
- `subagent-dsh-sdk` 子进程使用独立 `sdk` profile，不受本 patch 影响；需回归确认 assistant 仍走 `seagull-cloud`（`session-controller` 中 `ROCK_ASSISTANT_PROVIDER = seagull-cloud`）。
