# Development: REQ-0110_DEVELOPMENT

## 基本信息

| 字段 | 值 |
|------|-----|
| 所属项目 | rock |
| Agent Name | dsh |
| Agent Session |  |
| 关联 Requirement | [REQ-0110 Rock 入口自然语言化 + onboarding todo UI](../requirement/REQ-0110_ROCK_NATURAL_ENTRY_TODO.md) |
| 关联 Plan | [ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN](../plan/ASSISTANT_SKILL_LAYERED_ACTIVATION_PLAN.md) |
| 状态 | 已完成（Rock 宿主机手动 boot 验证待执行） |

## 落地摘要

检测/调试入口去掉内联方法指令与 `serviceHint`，改为「自然语言任务 + 严格 JSON 契约 + 检索 skill 提示」；`assistant` preset persona 收敛为通用专属助理人格（引用工作指导），并挂 `todo` 工具（onboarding todo checklist 渲染）。

## 改动文件

| 文件 | 改动 |
|------|------|
| `workspace/rock/packages/rock/rock-tool-inventory/src/detect.ts` | `detectPrompt`/`debugPrompt` 去内联方法 + serviceHint/installDocUrl，改为检索 skill 提示 |
| `workspace/rock/packages/rock/rock-tool-inventory/tests/detect.spec.ts` | 更新 prompt 测试 |
| `workspace/rock/packages/bundle/rock-app/cordis.patch.yml` | persona 通用化 + 挂 `tool-todo` |
| `workspace/rock/packages/bundle/rock-app/package.json` | 增加 `@deepseek-ai/dsh-tool-todo` 依赖 |

## 验证

- [x] `npx tsc -b packages/rock/rock-tool-inventory/tsconfig.json` 通过。
- [x] `npx vitest run packages/rock/rock-tool-inventory/tests/detect.spec.ts` 通过（26 用例）。
- [x] `npx tsc -b packages/bundle/rock-app/tsconfig.json` 通过。
- [x] `npx vitest run scripts/verify-cordis-config.spec.ts` 通过。
- [ ] Rock 宿主机手动 boot 验证（调试/检测按钮 → LLM 自检索 skill 执行）。

## 备注

- onboarding 入口仍通过 `uiWorkspace.startSession` 打开空白专属助理会话，未显式发送自然语言任务；助理依工作指导检索 onboarding skill。后续可补一个初始提示语，属增强项。
