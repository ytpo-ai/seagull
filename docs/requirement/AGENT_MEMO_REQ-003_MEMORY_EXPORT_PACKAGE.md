# Requirement: AGENT_MEMO_REQ-003_MEMORY_EXPORT_PACKAGE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | AGENT_MEMO_REQ-003 |
| 所属 Feature | [AGENT_MEMO](../feature/AGENT_MEMO.md)（记忆随行打包 B6） |
| 所属 Plan | [SEAGULL_CP_M5_HANDOVER_PLAN](../plan/SEAGULL_CP_M5_HANDOVER_PLAN.md) |
| 需求管理 ID | — |
| OpenCode Session | — |
| 状态 | in-progress |
| 创建日期 | 2026-11-14 |
| 最后更新 | 2026-11-14 |

## 2. 需求描述

### 2.1 背景

「Agent 人才市场」是远期愿景（`POSITIONING.md` §2：agent 可打包、可分享、可交易）。CEO 评审指出路径依赖风险（`CEO_REVIEW.md` S10）：打包一个 agent 时，它在 Mem0 里的记忆怎么跟着走？裁决 B6 定案「人才市场记忆随行：导出 = Mongo 元数据 + Mem0 内容快照，打包为自包含包」。M1 已落 `MemoryExportService` 骨架（只回元数据 + 引用 ID，`contentSnapshot` 标注「M5 完整实现」）。本需求补齐 Mem0 内容快照，产出自包含包。

### 2.2 目标

1. **Mem0 内容快照**：`Mem0Provider` 增「按 `memoryRefId` 拉取内容」能力，配合 Mongo `agent_memories` 元数据，产出「元数据 + 内容」一一对应的快照。
2. **自包含包**：`MemoryExportService.export(agentId)` 返回 `MemoryExportPackage`（Mongo 元数据 + `contentSnapshot` 内容快照），可打包分发；不再返回占位 note。
3. **容错**：单条 `memoryRefId` 拉取失败 → 标记 `snapshotErrors`（记录失败的引用 ID + 原因），不毁整包（S2 引用失效救援）。

### 2.3 验收条件

- [ ] `Mem0Provider` 具备按 `memoryRefId` 取内容能力（复用 v2.2.1 `GET /memories/{id}` 端点）。
- [ ] `MemoryExportService.export(agentId)` 返回 `MemoryExportPackage`，其中 `contentSnapshot` 含逐条内容（`{ memoryRefId, content }`），不再返回占位 note。
- [ ] 单条引用失效/拉取失败 → `snapshotErrors` 记录，其余条目正常打包。
- [ ] 相关测试通过（含部分失败容错 + 引用失效敌意 QA）；`AGENT_MEMO` 追溯表登记；roadmap §5 M5 状态更新。

## 3. 技术方案摘要

- **provider**：`modules/memory/providers/mem0.provider.ts` 增 `fetchContents(memoryRefIds: string[])`（`GET /memories/{id}`，逐条容错，返回 `{ memoryRefId, content, error? }[]`）。
- **service**：`modules/memory/memory-export.service.ts` 完整实现 `export()`：读 Mongo 元数据（`agent_memories`）→ 按 `memoryRefId` 拉 Mem0 内容快照 → 组装 `MemoryExportPackage`（`metadata` + `contentSnapshot.entries` + `snapshotErrors`）。
- **导出入口**：视需暴露调试/导出端点（默认可选，对齐 M1「默认不新增对外端点」）。

### 影响范围

- **后端**：`app/backend/apps/agents/src/modules/memory/providers/mem0.provider.ts`、`modules/memory/memory-export.service.ts`。
- **数据库**：无新增（读 `agent_memories` 元数据）。
- **API**：可选导出端点（默认不新增对外端点）。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/AGENT_MEMO_REQ-003_DEVELOPMENT.md) | 待落盘 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- **约束**：B6（导出 = Mongo 元数据 + Mem0 内容快照，自包含包）/ S2（引用失效校验救援）。
- **边界**：本需求只落「导出/打包」，不落「导入/交易」（人才市场远期）。
- **依赖**：M1（`MemoryExportService` 骨架 + `memoryRefId` 已回填）✅。
