# Requirement: REQ-0159_ROCK_CONNECTOR_KEY_SETTINGS_EDIT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0159 |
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

connector key 目前只在首次 onboarding 向导（`shell.overlay`）中填写，之后无 UI 可修改/更换。员工更换 key 时需手动删除本地 `.rock/connector-key.json`，体验差且易误操作。

### 2.2 目标

在 Rock 设置页新增 connector key 的查看与更换入口，复用 onboarding 的 `resolve + addKey` 校验链路，破坏性更换需二次确认，成功后通知 `seagull-identity` 重新同步认领。

### 2.3 验收条件

- [ ] 设置页新增「Connector」分区（`settings.section`），展示当前 `clientId`/`employeeId` 与掩码 key。
- [ ] 支持更换 key（输入新 key → `resolve` 校验 → 成功持久化 → 通知 identity 重同步）。
- [ ] 更换为破坏性操作，需二次确认；校验失败 in-place 提示可重试。
- [ ] 未配置 key 时给出引导（可跳转 onboarding 或就地填写）。

## 3. 技术方案摘要

- `rock-onboarding` 后端：新增 `@Remote getMaskedKey()`（或返回掩码 key + 元信息），复用现有 `addKey()`。
- `rock-onboarding` 前端：新增 `settings.section` 注册（复用 `dsh-client-ui-settings` 的 slot），组件复用 `dsh-client-ui-primitives`，文案走 typed locale 字典（中/英）。
- `rock-app` bundle 无需额外行（`rock-onboarding` 已挂载）；确认 `ui-settings`/`ui-settings-general` 未被禁用。

### 影响范围

- **后端**：`rock-onboarding`。
- **前端**：`rock-onboarding/src/client`（新设置分区 + locale）。
- **数据库**：无。
- **API**：`rockOnboarding` Remote 新增方法。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0159_DEVELOPMENT.md) | 已完成 |

## 5. 备注

- 参考 feature 文档 `ROCK_ONBOARDING.md` §2 步骤1：key 为 secret，掩码显示，不用 `alert`。
- 更换 key 后需 `notifyIdentity()`（现有 `addKey` 已实现），确保认领与 gateway 上报使用新身份。
