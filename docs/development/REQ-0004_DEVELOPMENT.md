# Development: REQ-0004_MEMORY_EXPORT_PACKAGE（记忆随行打包 B6）

> 关联 Plan：`docs/plan/SEAGULL_CP_M5_HANDOVER_PLAN.md` · Requirement：`docs/requirement/REQ-0004_MEMORY_EXPORT_PACKAGE.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0004_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

补齐 M1 预留的 `MemoryExportService` 骨架，落地 B6「人才市场记忆随行」完整实现：

- 导出 = **Mongo 编排元数据 + Mem0 内容快照**，打包为自包含包（`MemoryExportPackage`）。
- `Mem0Provider` 增 `fetchContents`（`GET /memories/{id}` 逐条拉内容快照）。
- 单条引用失效/拉取失败 → `snapshotErrors` 记录，不毁整包（S2 引用失效救援）。

## 2. 关键决策

| 项 | 结论 |
|---|---|
| 内容快照来源 | Mem0 v2.2.1 `GET /memories/{id}`（返回 `{ memory, ... }`），逐条按 `memoryRefId` 拉取 |
| 容错策略 | 单条失败标记 `snapshotErrors`（`{ memoryRefId, error }`），其余条目正常打包；导出不因单条失败整体失败 |
| SPI 扩展 | `MemoryProvider` 增可选 `fetchContents?(memoryRefIds)`（内容快照能力，B6 专用），保持 provider-agnostic |
| 内容形态 | 兼容 `{ memory }` 与 `{ results: [{ memory }] }` 两种响应（`extractMemoryContent`） |

## 3. 实现改动

- `modules/memory/contracts/memory-provider.interface.ts`：新增 `fetchContents?` 契约。
- `modules/memory/providers/mem0.provider.ts`：新增 `fetchContents()`（去重 + 逐条容错）+ `extractMemoryContent()`（兼容两种响应形态）。
- `modules/memory/memory-export.service.ts`：完整实现 `export(agentId)`——读 `agent_memories` 元数据 → 收集 `memoryRefId` → `provider.fetchContents` → 组装 `MemoryExportPackage`（`metadata` + `contentSnapshot.entries` + `snapshotErrors`）。

## 4. 验证结果

- `memory-export.service.spec.ts` 2 用例通过：正常导出（元数据 + 内容快照对齐）、部分失败容错（`snapshotErrors` 记录失效引用）。
- `build:agents` 编译通过；ESLint 通过。

## 5. 遗留 / 待确认

- Mem0 v2.2.1 `GET /memories/{id}` 响应契约已按 `{ memory }` 假设实现 + 单测，未对活体 Mem0 服务做端到端验证（`fetchContents` 真实拉取）。
- 导出端点未暴露为对外 API（对齐 M1「默认不新增对外端点」）；若人才市场需要，可补 `GET /agents/:id/memory-export` 端点。
- 「导入/交易」不在本需求范围（人才市场远期）。
