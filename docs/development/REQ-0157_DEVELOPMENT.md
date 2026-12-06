# Development: REQ-0157_PROVIDER_SUPPORT_MODELS_UI

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0157_DEVELOPMENT |
| 关联 Requirement | [REQ-0157](../requirement/REQ-0157_PROVIDER_SUPPORT_MODELS_UI.md) |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | [MODEL_CHANNEL_PROVIDER_SUPPORT_MODELS_UI_PLAN](../plan/MODEL_CHANNEL_PROVIDER_SUPPORT_MODELS_UI_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-9bf0c8ef-f3e6-4754-b068-9852937b2d9f |
| 开发日期 | 2026-11-27 |
| 状态 | 已完成 |

## 2. 实现摘要

针对「渠道管理 → 渠道编辑 → 支持模型」Tab 的三处展示与搜索优化：

- 「支持的模型」由胶囊改为列表行，显示模型名 + id + 外部提供商，行尾提供 `TrashIcon` 删除按钮。
- 「模型添加列表」每行补齐 id，并将「加载更多」改为「上一页 / 下一页 + 第 X/Y 页」分页。
- 「测试模型」下拉每个选项显示模型名 + id + 外部提供商。
- 后端搜索关键词匹配范围由 `name/model/id` 扩展为 `name/model/id/provider/family`，实现模型名 / id / 外部提供商 / 系列模糊搜索。

## 3. 代码改动点

### 后端

| 文件 | 改动说明 |
|------|----------|
| `apps/agents/src/modules/models/model-management.service.ts` | `searchModels` 关键词 `$or` 增加 `{ provider: regex }`、`{ family: regex }` |

### 前端

| 文件 | 改动说明 |
|------|----------|
| `app/frontend/src/pages/Providers.tsx` | `ModelMultiSelect`：已选模型改列表行 + 删除按钮；添加列表行显示 name/id/provider 并改分页；`ProviderEditDrawer`：测试下拉补 id/provider；搜索 placeholder 更新；移除未再使用的 `XMarkIcon` 导入 |

### 数据库 / Schema

无。

## 4. 验证结果

- [x] Lint / TypeCheck 通过（前端 `npx tsc --noEmit` exit 0；后端 `npx nest build agents` exit 0）
- [x] 构建通过（前端 `npm run build`，tsc + vite 均成功）
- [ ] 单元测试通过（无新增/改动测试；改动为展示与检索，无单测覆盖）
- [ ] 功能验证通过（需运行时回归：模型添加/删除、分页切换、测试下拉、关键词搜索 provider/family）

## 5. 踩坑记录

- 后端 `provider`、`model` 字段为 `lowercase` 存储，`family` 由 taxonomy 计算后存小写；搜索正则已用 `'i'` 忽略大小写，匹配不受存储大小写影响。
- 前端「已选模型」回显依赖 `getModelsByIds` 返回顺序，原胶囊列表即按该顺序渲染，本次保留原逻辑，仅改展示形态，避免引入排序变更。
- 移除 `hasMore` 派生变量后，`total` 仍被 `totalPages = Math.max(1, Math.ceil(total / pageSize))` 使用，未产生未使用变量告警。

## 6. 关联 Fix

无。

## 7. 追加变更（2026-11-28）

### 移除官方预设中的两个百炼提供商

在「添加渠道 → 官方预设」清单中移除两个百炼（阿里云百炼）提供商：

| 移除项 | key |
|---|---|
| 阿里云百炼 (Qwen) | `alibaba` |
| 阿里云百炼 (Token Plan) | `alibaba-token-plan` |

- **改动文件**：`app/data/official-presets.json`（删除两个预设条目，官方预设 12 → 10）。
- **验证**：JSON 校验通过（`python3 -m json.tool` exit 0）。
- **备注**：官方预设由 `official-presets.ts` 模块加载时一次性读取（`OFFICIAL_PRESETS = loadPresets()`），修改后需重启 agents 服务生效；`app/data/model-providers.json` 未改动（影响模型页「外部渠道」分组，与添加渠道预设是两处数据）。
