# Development: REQ-0152_DELETE_LEGACY_PROVIDER_CODE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0152_DEVELOPMENT |
| 关联 Requirement | [REQ-0152](../requirement/REQ-0152_DELETE_LEGACY_PROVIDER_CODE.md) |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [LEGACY_LLM_PROVIDER_CLEANUP_PLAN](../plan/LEGACY_LLM_PROVIDER_CLEANUP_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-eb1c7070-286c-4b6e-b18e-0f9d72d59880 |
| 开发日期 | 2026-11-27 |
| 状态 | 已完成 |

## 2. 实现摘要

在 REQ-0151 使旧回退不可达后，删除旧 LLM 接入代码与遗留调试端点：

- 删除 `libs/models/src/aiv2-provider.ts` 与 `v1/*`（`base/openai/anthropic/google-provider`），`index.ts` 清空。
- 删除 `model.controller.ts`（`/models` 遗留调试端点），`model.module.ts` 移除 `ModelController`。
- 前端删除 `modelService.chat` / `modelService.registerModel` 死代码；`ModelTestPanel.tsx` 密钥来源文案改为「渠道 Key」。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `libs/models/src/aiv2-provider.ts` | 删除 |
| `libs/models/src/v1/base-provider.ts` / `openai-provider.ts` / `anthropic-provider.ts` / `google-provider.ts` | 删除 |
| `libs/models/src/index.ts` | 清空导出（保留说明注释） |
| `apps/agents/src/modules/models/model.controller.ts` | 删除（`/models` 遗留端点） |
| `apps/agents/src/modules/models/model.module.ts` | 移除 `ModelController` 注册 |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/services/modelService.ts` | 删除 `chat` / `registerModel` 死代码 |
| `app/frontend/src/components/agents/ModelTestPanel.tsx` | 密钥来源文案改为「渠道 Key」 |

### 数据库 / Schema

无。

## 4. 验证结果

- [x] Lint / TypeCheck 通过
- [ ] 单元测试通过（无相关测试）
- [x] `grep` 确认 `AIV2Provider` / `BaseAIProvider` / `OpenAIProvider` / `AnthropicProvider` / `GoogleAIProvider` 代码引用零残留（历史文档除外）

## 5. 踩坑记录

- 删除 `model.controller.ts` 前先确认前端：`modelService.chat`/`registerModel` 在 `app/frontend/src` 无任何调用，模型列表/测试全走 `/model-management/*` 与 `/agents/:id/test`，故 `/models` 端点为纯死代码。
- 网关 `gateway-proxy.service.ts` 中 `/api/models` 路由保留（无前端命中后不再起作用），如需彻底清理可另行处理。

## 6. 关联 Fix

无。
