# Development: MODEL_CHANNEL_OFFICIAL_PRESETS_CLEANUP

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | MODEL_CHANNEL_OFFICIAL_PRESETS_CLEANUP |
| 关联 Requirement | —（数据配置调整，无正式 REQ） |
| 所属 Feature | [AGENT_MODEL_CHANNEL](../feature/AGENT_MODEL_CHANNEL.md) |
| 所属 Plan | — |
| Agent Name | dsh |
| Agent Session | session-9bf0c8ef-f3e6-4754-b068-9852937b2d9f |
| 开发日期 | 2026-11-28 |
| 状态 | 已完成 |

## 2. 实现摘要

移除「添加渠道 → 官方预设」列表中的两个百炼（阿里云百炼）官方提供商，避免在渠道接入时暴露这两个预设选项：

- 阿里云百炼 (Qwen)：`key = alibaba`
- 阿里云百炼 (Token Plan)：`key = alibaba-token-plan`

官方预设从 12 个减少到 10 个。

## 3. 代码改动点

### 数据 / 配置

| 文件 | 改动说明 |
|------|----------|
| `app/data/official-presets.json` | 移除 `alibaba` 与 `alibaba-token-plan` 两个预设条目（共 33 行删除） |

### 后端 / 前端 / 数据库 / Schema

无（纯数据配置变更，官方预设由 `official-presets.ts` 运行时加载该 JSON）。

## 4. 验证结果

- [x] JSON 校验通过（`python3 -c "import json; json.load(...)"` exit 0）
- [x] 移除后预设清单正确（剩余 10 个，且不含 alibaba / alibaba-token-plan）
- [ ] 功能验证通过（需重启 `agents` 服务后，在「添加渠道 → 官方预设」中确认两项已消失）

## 5. 踩坑记录

- 官方预设列表在 `app/backend/apps/agents/src/modules/providers/official-presets.ts` 模块加载时通过 `OFFICIAL_PRESETS = loadPresets()` **一次性读取**，修改 JSON 后不会热更新，需重启 agents 服务生效。
- `app/data/model-providers.json` 中 `alibaba` / `alibaba-token-plan` 仍标记为 `official` 类型；该文件影响的是「模型管理页 → 外部渠道」的官方/第三方分组，与「添加渠道官方预设」是两处不同数据，本次未改动。

## 6. 关联 Fix

无。
