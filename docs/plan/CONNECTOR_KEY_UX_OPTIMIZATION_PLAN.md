# Plan: Connector/Project Key 交互与显示格式统一优化

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | PLAN-0291 |
| 所属 Feature | [CONNECTOR](../feature/CONNECTOR.md) |
| 所属项目 | Seagull + Rock |
| Agent Name | 产品技术Leader（bot-b0005） |
| Agent Session | |
| 状态 | draft |
| 优先级 | medium |
| 创建日期 | 2026-12-09 |

## 2. 背景

Seagull 个人中心与 Rock 工作台的 key（Connector Key / Project Key）创建与展示体验与市面上主流产品（OpenAI 等）不一致：

1. 个人中心的 Connector Key 创建是「内联输入框 + 生成按钮」的平铺式交互，缺少「点击创建 → 弹窗输入 label → 展示 key → 复制」的标准弹窗流程；Project 详情页已有标准弹窗可参考。
2. 已创建的 key 在列表中以「前缀 + 前几位 + 省略号」展示（`sk-connector-12345678…`、`sk-proj-12345678…`），与主流「`sk-proj-****`（后四位）」格式不符，识别度低。
3. Rock 设置-连接器编辑页同样使用「前 8 位 + `***`」的旧格式。

## 3. 目标

统一 key 的创建交互与展示格式：

- Connector Key 创建改为「弹窗」交互（对齐 Project key 创建弹窗）。
- 所有已创建 key（Project Key / Connector Key）在页面上统一按 `sk-{category}-{后四位}` 格式展示（如 `sk-proj-ab12`、`sk-connector-cd34`）。
- Rock 设置-连接器编辑页同步该格式。

## 4. 执行步骤

1. [ ] 需求一：个人中心 Connector Key 创建改为弹窗交互（参考 Project key 弹窗）。
2. [ ] 需求二：Seagull 端 Project Key / Connector Key 展示格式改为 `sk-{category}-{后四位}`。
3. [ ] 需求三：Rock 设置-连接器编辑页 key 展示格式改为 `sk-connector-{后四位}`。

## 5. 文件级实施指导

> 三个 requirement 可独立交付、独立验收。执行 agent 按对应小节开工，无需重读全库。

### 5.1 需求一：Connector Key 创建弹窗（Seagull）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/frontend/src/pages/PersonalCenter.tsx`（修改） | 将「内联 input(`clientName`) + 生成 Key 按钮」（第 311~328 行）与「内联展示新 key + 复制」（第 338~362 行）重构为弹窗：点击「生成 Key」→ 弹窗 step1 输入「Key 名称(label)」→ 点「生成」→ step2 展示明文 key（仅一次 ⚠️）+「复制」+「完成」关闭。新增 `showCreateKey` 状态；`generatedKey` 展示块移入弹窗 step2；关闭时清空 `generatedKey`/`clientName`；空态文案改为「暂无 Connector Key，点击右上角生成」。复用现有 `copyText`。参考 `app/frontend/src/pages/ProjectDetail.tsx` 的「Create API Key Modal」（第 828~903 行）交互结构。 | `connectorService.registerClient(name)` 已支持 name（label）；`RegisteredConnectorClient { clientId, name, key, keyPrefix, ... }`。无需后端改动。 | 点击「生成 Key」弹窗；输入 label → 生成后弹窗内展示明文 key 并可复制；关闭后列表刷新出现新 key；再次打开无残留。 |

### 5.2 需求二：Key 展示格式 `sk-{category}-{后四位}`（Seagull）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `app/backend/apps/agents/src/modules/connectors/connector-client/connector-client.service.ts`（修改） | `buildKeyPrefix`（第 361~364 行）由 `${PREFIX}${body.slice(0, 8)}` 改为 `${PREFIX}${body.slice(-4)}`（`sk-connector-` + 后四位）。 | `ConnectorClient.keyPrefix`（`sk-connector-XXXX`）；`RegisteredConnectorClient`/`ConnectorClientInfo` 字段不变。 | 新建 connector key 后 `keyPrefix === 'sk-connector-' + rawKey 后 4 位`。 |
| `app/backend/src/modules/projects/projects.service.ts`（修改） | `generateApiKey`（第 440~445 行）`keyPrefix = rawKey.slice(0, 16) + '...'` 改为 `keyPrefix = 'sk-proj-' + rawKey.slice(-4)`。 | `ProjectApiKey.keyPrefix`（`sk-proj-XXXX`）；`ProjectApiKeyResponse` 字段不变。 | 新建 project key 后 `keyPrefix === 'sk-proj-' + rawKey 后 4 位`。 |
| `app/frontend/src/pages/PersonalCenter.tsx`（修改） | 第 374 行 `{client.keyPrefix}…` 去掉 `…`，改为 `{client.keyPrefix}`（新 keyPrefix 已是完整 `sk-connector-XXXX`）。 | `ConnectorClientInfo.keyPrefix`。 | 列表行展示 `sk-connector-XXXX`，无多余省略号。 |
| `app/frontend/src/pages/ProjectDetail.tsx`（无需改） | 第 667 行 `<code>{key.keyPrefix}</code>` 已直接展示，后端改动后自动生效。 | — | 展示 `sk-proj-XXXX`。 |
| `app/frontend/src/pages/RockManagement.tsx`（无需改） | 第 257 行 `<dd>{detail.keyPrefix}</dd>` 已直接展示，后端改动后自动生效。 | — | 展示 `sk-connector-XXXX`。 |

> ⚠️ 存量数据：明文 key 不落库（仅存 `keyHash` + `keyPrefix`），存量 key 无法回填后四位。新格式仅对**改动后新建的 key** 生效；存量 key 维持旧 `keyPrefix` 展示。默认接受「向前生效」，无需迁移脚本。若产品要求存量统一，需另议（重签 key 或前端对旧值降级为 `sk-{category}-****` 占位）。

### 5.3 需求三：Rock 设置-连接器编辑页展示格式（workspace/rock 独立仓库）

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `workspace/rock/packages/rock/rock-onboarding/src/service.ts`（修改） | `maskKey`（第 96~100 行）当前返回 `${key.slice(0,8)}***`；改为返回 `sk-connector-` + 后四位（rock 本地持久化明文 `record.key`，可直接取后四位；建议 `key.slice(0, CONNECTOR_PREFIX.length) + key.slice(-4)`，前缀可从 key 解析或复用常量）。 | `ConnectorKeyView.maskedKey` 值语义由「前缀+***」变为「`sk-connector-XXXX`」。 | `getKeyView()` 返回 `sk-connector-XXXX`。 |
| `workspace/rock/packages/rock/rock-onboarding/src/types.ts`（修改） | 第 28 行注释 `e.g. sk-connector-***` 更新为 `e.g. sk-connector-<last4>`。 | 仅注释。 | 注释与实现一致。 |
| `workspace/rock/packages/rock/rock-onboarding/src/client/ConnectorSection.tsx`（无需改） | 第 101 行 `{view.maskedKey}` 随 `maskKey` 生效。 | — | 设置-连接器页显示 `sk-connector-XXXX`。 |
| `workspace/rock/packages/rock/rock-onboarding/tests/rock-onboarding.spec.ts`（修改） | 第 45 行断言 `maskedKey: 'sk-conne***'` 更新为新格式断言。 | — | 单测通过（`pnpm test` 于 rock 仓库）。 |

> Rock 端遵守 `workspace/rock/AGENTS.md`：ESM、locale-owned 文案（本改动不新增文案，placeholder 已为 `sk-connector-...`）、改动后跑 `pnpm test` / `pnpm build:check`。UI 遵循 `workspace/rock/docs/rules/UI.md`（复用 `dsh-client-ui-primitives`，本改动仅字符串格式，无新 UI）。

## 6. Requirement 拆解

| 编号 | 需求简述 | 文档 | 状态 |
|------|----------|------|------|
| REQ-0214 | Connector Key 创建弹窗交互 | [链接](../requirement/REQ-0214_CONNECTOR_KEY_CREATE_MODAL.md) | draft |
| REQ-0215 | Key 展示格式 `sk-{category}-{后四位}`（Seagull） | [链接](../requirement/REQ-0215_KEY_DISPLAY_LAST4.md) | draft |
| REQ-0216 | Rock 连接器编辑页 key 展示格式 | [链接](../requirement/REQ-0216_ROCK_KEY_DISPLAY_LAST4.md) | draft |

## 7. 关键影响点

- **后端**：`connector-client.service.ts`、`projects.service.ts`（仅 `keyPrefix` 计算逻辑，无接口/Schema 变更）。
- **前端**：`PersonalCenter.tsx`（弹窗 + 显示）、`ProjectDetail.tsx`（自动生效）、`RockManagement.tsx`（自动生效）。
- **Rock**：`rock-onboarding` 插件（service/types/client/tests）。
- **数据库**：无 Schema 变更；`keyPrefix` 为既有字段，仅新写入值变化。
- **API**：无接口变更。
- **文档**：本 plan + requirement 文档 + `docs/feature/CONNECTOR.md` 追溯表登记。

## 8. 风险与依赖

- **存量 key 无法回填后四位**（明文不落库）：新格式仅向前生效，需明确接受或另议。
- 需求一/二均改动 `PersonalCenter.tsx`，建议在同一 plan 分支串行交付，避免冲突。
- Rock 为独立 git 仓库，需在 `workspace/rock` 内独立提交。

## 9. 备注

- 参考实现：Project key 创建弹窗见 `app/frontend/src/pages/ProjectDetail.tsx`（第 828~903 行）。
- 相关既有 plan：`CONNECTOR_UI_KEY_AND_CLAIM_PLAN`（REQ-0028）、`ROCK_CLIENT_OPTIMIZATION_PLAN`（REQ-0159）。
