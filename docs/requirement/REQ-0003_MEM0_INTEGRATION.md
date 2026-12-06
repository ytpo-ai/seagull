# Requirement: REQ-0003_MEM0_INTEGRATION

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-002 |
| 所属 Feature | [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆）· [AGENT_RUNTIME](../feature/AGENT_RUNTIME.md)（上下文注入） |
| 所属 Plan | [SEAGULL_CP_M1_MEM0_INTEGRATION_PLAN](../plan/SEAGULL_CP_M1_MEM0_INTEGRATION_PLAN.md) |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

产品已重定位为 Agent 控制平面，记忆**内容真相源 = 外部 Mem0**（D-031），Mongo `agent_memories` 只承载编排层元数据（引用 ID + scope + 评价 + provenance + 审核态）。M0 已落地 `agent_memories` schema + `MemoryProvider` SPI 接口。本需求按 roadmap M1 把 Mem0 接进来，并落实三条不可让步约束：护栏不丢（CRITICAL #4）、降级不静默（CRITICAL #3）、scope 强制 filter。

### 2.2 目标

1. 接入 Mem0 自托管服务 + 配置基座（遥测关闭）。
2. 实现 Mem0 HTTP adapter（`MemoryProvider` 实现）：`recall`（scope 强制 filter + scoreDetail）、`write`（幂等 + 异步）、`health`/`forget`/`rebuild`。
3. 落地编排层护栏（G-5 防投毒 / 审核态 promote / provenance / scope 权限 D-015）。
4. 降级不静默：recall 超时 → 仅身份内核 + `memory_degraded` + 告警；health 失败 → degraded + 告警；写失败 → 重试 + 死信 + 告警。
5. 打通写入/评价回流 + B6 记忆随行导出接口预留。

### 2.3 验收条件

- [ ] Mem0 服务可健康检查（`health()` 返回 ok），遥测关闭配置生效。
- [ ] `Mem0Provider.recall` 的 filter 必含 scope（单测断言），`explain=true` 结果映射出 `scoreDetail`，`provenance.provider='mem0'`。
- [ ] `Mem0Provider.write` 幂等（`requestId=attemptId`），返回 `eventId`，失败抛错由 router 接管。
- [ ] V4：agent 尝试写 `core` 记忆被拒（需审核 promote）。
- [ ] `core`/`team` 记忆经审核 promote 后 `status` 变为 `active`；provenance 必填校验。
- [ ] V6：mock provider 超时 → 800ms 内降级为「仅身份内核」+ 记录 `memory_degraded` 事件 + 告警，run 不失败。
- [ ] scope 读权限按 D-015 校验（专属助理隔离）；scope 不泄漏断言测试通过。
- [ ] `memoryRefId` 在写入后回填；评价回流方法可记录「引用/评分」。
- [ ] `MemoryExportService` 接口骨架存在（B6，M5 完整实现）。
- [ ] 相关单测通过；`AGENT_MEMO.md` 追溯表已登记；roadmap §5 M1 状态更新。

## 3. 技术方案摘要

详见 [`AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD`](../technical/AGENT_MEMORY_PLUGGABLE_ARCHITECTURE.MD) §7（外部接入规范 + 降级回退）与 §3.3/§3.4（Memory SPI + 数据模型）。关键实现点：

- **Mem0 adapter**：`modules/memory/providers/mem0.provider.ts` 实现 `MemoryProvider`（`id='mem0'`、`capabilities=['vector','extract','team']`）；HTTP 复用 axios（对齐 `opencode.adapter.ts` 超时/退避）。
- **版本对齐**：自托管 Mem0 从源码构建 v2.2.1（pgvector-only、无 Neo4j），REST 端点为 `/memories` + `/search`（`top_k`）+ `/health`（server 补），adapter 已对齐（见 development 文档）。
- **Router/Registry**：`memory-provider.registry.ts`（启动期 capabilities fail-fast）+ `memory-router.service.ts`（召回编排 + 降级）+ `memory.module.ts`（DI 装配）。
- **护栏**：落在 Mongo `agent_memories`（G-5 审核态、provenance、scope + D-015 权限）。
- **降级**：recall 超时 → 身份内核（`identity-kernel.renderer` 产物）+ `memory_degraded` + message-center `system_alert`；写失败 → 重试 3 次 → 死信 + 告警。
- **导出预留**：`memory-export.service.ts` 接口骨架（B6）。

### 影响范围

- **后端**：`apps/agents/src/modules/memory/`（provider/router/registry/module/export）+ `src/config/memory.config.ts`。
- **前端**：无（M1 不新增对外 UI）。
- **数据库**：`agent_memories` 填充 `memoryRefId` + 审核态流转。
- **部署**：docker-compose 增加 Mem0 服务。
- **API**：默认不新增对外端点（调试/试检索端点可选）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0003_DEVELOPMENT.md) | 已落盘（部署 + adapter 对齐 v2.2.1） |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **风险**：M1 单向门 → 落地前真实 memo A/B；scope 泄漏 → 强制 filter + 权限 + 断言；护栏丢失 → 上移编排层强制执行；遥测合规 → 部署强制关闭。
- **边界**：M1 降级目标为「仅身份内核」，native provider（关键词/向量路）留 M2；记忆随行导出 M1 只落接口骨架，完整实现留 M5。
- **依赖**：依赖 M0（`agent_memories` schema + `MemoryProvider` SPI）；为 M2（记忆注入）与 M5（B6 导出）提供基础。
