# Plan: 渠道管理页面优化（模型自定义 / 编辑抽屉 / 多渠道）

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0202 |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 需求管理 ID | — |
| 所属项目 | — |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | — |
| 优先级 | — |
| 创建日期 | 2026-11-12 |

## 背景

渠道管理页面（`/providers`，即模型接入渠道 Provider）当前存在三类问题：

1. **预设模型与实际不符且不可自定义**：官方预设（如 DeepSeek）的 `supportedModels` 由后端硬编码，用户无法手动增删渠道支持的模型，也无法从已有 LLM 模型库中筛选添加；连通性测试是 stub（恒返回 `success: true`），未真实请求上游。
2. **编辑体验差**：编辑用居中模态框，测试/删除按钮散落在列表行内，编辑时无法同时进行测试。
3. **同一官方预设只能开通一个渠道**：`POST /providers/from-preset` 按 `presetKey` 查重（已开通即 CONFLICT），且默认名复用 `preset.label` 会撞 `name` 唯一索引，导致无法用不同 API Key 开通多个 DeepSeek 等官方渠道。

## 目标

1. 渠道支持模型自定义：可从已有 LLM 列表筛选添加/移除渠道支持的模型，并提供真实连通性测试能力。
2. 渠道编辑改为右侧抽屉展示，测试/删除按钮放入抽屉内。
3. 同一官方预设支持开通多个渠道（不同 API Key 对应不同渠道）。

## 执行步骤

1. [ ] 后端：支持同一预设多个渠道——移除 `from-preset` 的 `presetKey` 冲突校验；`createFromPreset` 默认名去重（已存在则自动加后缀）
2. [ ] 后端：实现真实连通性测试——`ProviderModule` 引入 `ProxyModule` + `ModelRegistry`；`ProvidersService.testConnection` 调 `ProxyService.chat`（最小 `maxTokens` ping），返回真实结果/延迟/tokens
3. [ ] 前端：接入 LLM 模型库数据源（复用 `modelService.getAvailableModels()`，按 provider/关键词筛选）
4. [ ] 前端：渠道编辑改为右侧抽屉 `ProviderEditDrawer`，测试/删除按钮移入抽屉，列表仅保留「编辑」入口
5. [ ] 前端：抽屉内实现模型自定义增删 + 连通性测试；手动创建也支持模型选择（预设创建仍自动导入预设模型）
6. [ ] 验证（tsc/build）+ 更新 `docs/feature/AGENT_MODEL_CHANNEL.md` 追溯表 + 提交

## 关键影响点

- **后端**：`providers.controller.ts` / `providers.service.ts` / `provider.module.ts`（新增 ProxyModule、ModelRegistry 依赖）
- **前端**：`pages/Providers.tsx`（模态→抽屉重构，新增 `ProviderEditDrawer`）
- **API**：`POST /providers/from-preset` 语义变化（不再因 presetKey 重复而拒绝）；`POST /providers/:id/test` 返回真实测试结果
- **数据**：不新增/变更集合；`presetKey` 保持非唯一

## 风险与约束

- 真实连通性测试会发起外网请求，需设置超时并优雅降级（失败返回 `success: false` + 错误信息，不抛 500）
- `findByPresetKey` 目前仅 `from-preset` 使用，删除无副作用
- DeepSeek 等预设模型名变更不在本次范围（用户手动维护），本次仅提供手动修改能力
- 存量渠道 `supportedModels` 保持原样，不迁移

---

## 需求拆解（§5）

| Requirement | 简述 | 状态 |
|-------------|------|------|
| [REQ-0049 同一预设多渠道](../requirement/REQ-0049_MULTI_CHANNEL.md) | 同一官方预设可开通多个渠道（不同 API Key） | done |
| [REQ-0050 模型自定义与连通性测试](../requirement/REQ-0050_CUSTOM_MODEL_TEST.md) | 渠道模型从 LLM 库筛选增删 + 真实连通性测试 | done |
| [REQ-0051 编辑抽屉化](../requirement/REQ-0051_EDIT_DRAWER.md) | 渠道编辑改为右侧抽屉，测试/删除移入抽屉 | done |
