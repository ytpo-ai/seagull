# 项目待办清单（TODO）

集中记录待办事项，防止遗忘。

> 维护说明：编号格式 `TODO-<NNN>`（三位递增，不复用）；状态取值 `待处理` / `进行中` / `已完成` / `已取消`；创建时间为首次记录日期，完成时间为实际完成日期（未完成留 `-`）。

| 编号 | 内容 | 创建时间 | 状态 | 完成时间 |
|---|---|---|---|---|
| TODO-001 | 登录页面加邮箱验证吗 | 2026-11-28 | 待处理 | - |
| TODO-002 | 添加用户不能设置密码，需要给用户生成一个设置密码的链接 | 2026-11-28 | 待处理 | - |
| TODO-003 | opencode LLM 路由 分支清理 | 2026-11-28 | 已完成 | 2026-12-31 |
| TODO-004 | 记忆系统重新设计 | 2026-11-28 | 待处理 | - |
| TODO-005 | 概览页面继续优化 | 2026-11-28 | 待处理 | - |
| TODO-006 | 清理废弃功能相关文档 | 2026-11-28 | 已完成 | 2026-11-28 |
| TODO-007 | agent bot `config.budget`（配额门禁）补结构化交互 UI（当前已隐藏 Config JSON 与「每日 Cost 额度」输入框） | 2026-11-28 | 待处理 | - |
| TODO-008 | agent bot `config.llm`（LLM 路由与软配额）补结构化交互 UI（当前已隐藏 Config JSON） | 2026-11-28 | 待处理 | - |
| TODO-009 | 移除 `config.execution`（opencode router）解析：项目不再支持主动发起 opencode runtime | 2026-11-28 | 已完成 | 2026-12-31 |
| TODO-010 | Codex 转发 `x-rock-session-id` 落地：Codex `model_providers` 支持 `env_http_headers`（值取环境变量，见 openai/codex PR #1473），在 relay provider 配置 `env_http_headers."x-rock-session-id" = "DSH_PARENT_SESSION_ID"` 即可让 Codex 把父会话 id 作为 header 发出（配合 `subagent-codex` 已注入的 `DSH_PARENT_SESSION_ID`）；落地后场景1（Codex 外部执行器）LLM 归并闭环 | 2026-11-28 | 待处理 | - |
| TODO-011 | `meeting-tool-handler.service.spec.ts` 2 个测试失败（getMeetingDetail/saveMeetingSummary）：handler 未解包 `callMeetingApi` 的 `{data:...}` 返回结构，需修复 handler 或 spec 的返回解包 | 2026-11-29 | 待处理 | - |
| TODO-012 | `memory-context.builder.ts` prompt 仍引用已下线 `agent-memory.*` 工具（死引用），需清理或改为现行记忆工具 | 2026-11-29 | 待处理 | - |
