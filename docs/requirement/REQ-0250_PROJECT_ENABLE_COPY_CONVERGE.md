# Requirement: REQ-0250_PROJECT_ENABLE_COPY_CONVERGE

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 需求编号 | REQ-0250 |
| 所属 Feature | [AGENT_BOT](../feature/AGENT_BOT.md) |
| 所属 Plan | [BOT_PROJECT_PERMISSION_PLAN](../plan/BOT_PROJECT_PERMISSION_PLAN.md) |
| 所属项目 | Rock |
| Agent Name | dsh |
| Agent Session | session-1a4f7b40-0834-4700-b50c-1dbd65c9c832 |
| 状态 | done |
| 创建日期 | 2026-12-20 |
| 最后更新 | 2026-12-20 |

## 2. 需求描述

### 2.1 背景

REQ-0242 把 Rock「项目管理」面板的「启用 / 停用 / 重置密钥」三个操作从 UI 下架，卡片收敛为单一「设置」按钮（抽屉仅保留目录设置）。副作用是 `.seagull/project.json` **失去了手动生成入口**——现在只有「部署专属 bot 时 `ensureProjectFile` 自动补写」一条隐式路径。

本次恢复「启用 / 停用」作为 `.seagull/project.json` 的显式生成 / 移除入口，并补两处体验：

1. **目录重绑定**：项目更换工作目录后，原目录的 `.seagull`（含 `project.json` 与 `tasks/` 归档）需要能搬到新目录，否则项目 bot 在新目录无法自签名、任务归档断档。
2. **key 自动收敛**：`botAuthKey` 是项目级共享密钥（云端一个 key 同步到所有 Rock）。云端轮换后，各 Rock 本地 `project.json` 仍是旧 key，需在 sync 时自动收敛到云端 key。

> 范围边界：本次**不做「重置密钥」**功能（用户明确排除）。

### 2.2 目标

1. 卡片 footer 用一个「…」Menu（默认折叠）承载「启用 / 停用」与「目录设置」两项操作。
2. `enabled` 状态改为反映 **`.seagull/project.json` 是否存在**（而非 `project-activations.json` 里的 activation 记录），与 REQ-0242 之后「key 可用性」语义一致。
3. 目录重绑定（目录实际变化）后弹确认框，可复制原 `.seagull` 文件夹到新目录。
4. `sync()` 后对**已启用**（文件已存在）项目做 key 自动收敛：本地 key ≠ 云端 key 且云端 key 非空时改写本地文件。

### 2.3 验收条件

- [ ] 项目卡片 footer 只有「…」按钮；展开后含「启用 / 停用」与「目录设置」两项。
- [ ] 「启用」写入 `.seagull/project.json`，「停用」删除之；卡片状态 Tag 即时回写。
- [ ] 目录变化后弹「复制原 `.seagull` 到新目录？」确认框；确认后新目录 `.seagull/`（`project.json` + `tasks/`）就位；跳过则不动。
- [ ] 云端 key 变化后，下次 `sync()` 自动改写已启用项目的本地 `project.json`；停用项目不被自动重新启用。
- [ ] `rock-project-manager` 单测 + typecheck + lint 通过；client locale 无硬编码（`verify-client-ui-i18n`）。

## 3. 技术方案摘要

全部改动落在 **rock 仓库** `packages/rock/rock-project-manager`，不涉及 seagull 云端后端。

### 3.1 文件级实施指导

| 文件（新增/修改） | 改动要点 | 关键数据结构/接口契约 | 验收点 |
|---|---|---|---|
| `src/index.ts` | ① `sync()` 尾部调用新增 `convergeProjectAuthFiles()`；② 新增私有 `convergeProjectAuthFiles()`：对每个已存在文件且云端 key 非空且 key 不一致的项目改写文件；③ `resolver().isProjectEnabled` 改为 `readProjectAuthFile(effectiveDir) !== null`；④ 新增 `@Remote copySeagullDir(projectId, fromDir, toDir)` | `copySeagullDir(id, from, to): { copied: boolean }`；`convergeProjectAuthFiles(): void` | 停用项目不自动启用；key 不一致自动改写；复制幂等 |
| `src/activation.ts` | 新增 `copySeagullDir(fromDir, toDir): boolean`（合并式递归复制 `<from>/.seagull` → `<to>/.seagull`，源不存在返回 false） | `copySeagullDir(from, to): boolean` | 源缺失 no-op；含 project.json + tasks |
| `src/types.ts` | `ProjectRow.enabled` / `ProjectAuth.enabled` 注释更新为「文件是否存在」 | — | typecheck 通过 |
| `src/client/ProjectsSection.tsx` | footer 改 `Menu`（`IconEllipsisOutlineRegular` anchor + `MenuItemButton`）；恢复启用状态 Tag；新增 `cardMenu`/`copyTarget` state；启用/停用调 `remote.enableProject`/`disableProject`；目录变化后弹复制确认框调 `remote.copySeagullDir` | `remote.enableProject/disableProject/copySeagullDir` | 卡片仅「…」入口；状态即时回写；复制弹窗按目录变化触发 |
| `src/client/locales.ts` | 增 `enable/disable/card.more/status.enabled/status.disabled/copy.*/toast.*`（en/zh 同步） | `RockProjectManagerKey` 扩展 | 无硬编码文案 |
| `tests/controller.spec.ts` | 新增 `copySeagullDir` / `convergeProjectAuthFiles` / `enabled` 文件存在判定用例 | — | 单测通过 |
| `README.md` | 同步「启用/停用恢复 + 目录重绑定复制 + key 收敛」语义 | — | 与代码一致 |

### 3.2 影响范围

- **后端（Seagull）**：无（不做重置密钥，不动云端接口）。
- **前端（Rock）**：`rock-project-manager` 面板交互与 Remote 扩展。
- **数据库**：无（本地 JSON 文件操作）。
- **API**：新增 Rock 内部 Remote `copySeagullDir`；其余复用既有 `enableProject`/`disableProject`。

## 4. 交付物与追溯

### 4.1 Development

| 文档 | 状态 |
|------|------|
| [开发记录](../development/REQ-0250_DEVELOPMENT.md) | 已完成 |

### 4.2 Fix 记录

| 日期 | 问题简述 | 文档 |
|------|----------|------|
| — | — | — |

## 5. 备注

- 「启用 / 停用」语义：启用 = 写 `.seagull/project.json`（项目 bot 可自签名）；停用 = 删文件（项目 bot 只能由 Rock 委派）。与 REQ-0242 之后的「鉴权由 key 可用性决定」一致，`enabled` 只是文件存在的信息态。
- 复制 `.seagull` 为合并式复制，不删除新目录已有文件；源 `.seagull` 缺失时静默跳过（no-op）。
- key 收敛只作用于「已存在 project.json」的项目；停用（文件缺失）项目不自动补写，避免破坏「停用」语义。
- Rock 为独立 git 仓库，与 seagull 主仓库分开提交。
