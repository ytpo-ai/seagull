---
name: agent-session-recording
description: 文档 Session ID 记录技能。创建/更新文档时，将当前 Agent 会话标识（Agent Name + Agent Session）写入「基本信息」，跨 Agent 工具通用（DSH / Codex / OpenCode / 未来其他工具）。
tags:
  - session-id
  - agent-name
  - doc-metadata
  - cross-agent
  - traceability
metadata:
  author: dsh
  version: "1.2.0"
  language: zh-CN
  applies_to:
    - requirement
    - development
    - plan
    - product
    - technical
    - guide
    - feature
    - fix
    - dailylog
  risk_level: low
  builtinForAllBots: true
  deployToExecutor: true
---

# Agent Session Recording（文档 Session ID 记录）

创建/更新文档时，把当前 Agent 的会话标识写入「基本信息」的 `Agent Name` 与 `Agent Session` 字段，保证文档可回溯到产出它的 Agent 会话。

> **跨 Agent 工具通用**：本技能不只针对 DSH / Codex / OpenCode 任一单一工具。后续接入其他 Agent 工具时，仅需在「§3 环境变量映射表」中补充对应条目即可，无需改动其余内容。

## 1. 触发场景

- 创建 requirement / development / plan / product / technical / guide / feature / fix 等文档，且「基本信息」要求填写 Session 时。
- 更新上述文档，需要补充或校正 `Agent Name` / `Agent Session` 字段时。

## 2. 通用规则（与具体 Agent 工具无关）

1. Agent 的 **session id 不会注入模型上下文**，只能通过 shell 工具读取环境变量获取。
2. 「基本信息」统一维护两个字段，且 `Agent Name` 写在 `Agent Session` **之前**：
   - **Agent Name**：当前 harness / Agent 工具标识（如 `codex`、`opencode`、`dsh`、未来新增工具名）。
   - **Agent Session**：当前会话标识（session id）；**必填**，优先用 shell 读环境变量获取；确实取不到时才留空并说明原因，不臆造。
3. 各文档类型的「基本信息」规则不同，但都遵循统一结构：`内部编号/文档标识 + Agent Name + Agent Session`。
4. 文档模板统一命名为 `_TEMPLATE.md`；新建文档以对应目录 `_TEMPLATE.md` 为骨架。

## 3. 环境变量映射表（跨工具，新增工具在此追加）

> **检测顺序**：`Codex → OpenCode → DSH`，**DSH 放最后**。因为 rock 派发任务给执行器时会注入 `$DSH_SHELL`（父环境/进程链最外层常是 dsh），若把 DSH 放前面，会把 codex / opencode 等执行器误判为 `dsh`。opencode 用 `$OPENCODE_SESSION_ID`（非空）判定：它是 opencode 自设的特有变量，比布尔变量 `$OPENCODE` 更可靠，也不受父环境 dsh 变量影响。

| Agent 工具 | 检测环境变量 | session id 环境变量 | Agent Name 取值 |
|---|---|---|---|
| Codex | `$CODEX_VERSION`（非空）或 `$CODEX_SESSION_ID` | `$CODEX_SESSION_ID` | `codex` |
| OpenCode | `$OPENCODE_SESSION_ID`（非空） | `$OPENCODE_SESSION_ID` | `opencode` |
| DSH | `$DSH_SHELL`（=1）或 `$DSH_SESSION_ID` | `$DSH_SESSION_ID` | `dsh` |
| 未来其他工具 | 待补充 | 待补充 | 待补充 |

## 4. 执行步骤

1. 用 shell 判断当前 harness 并读取对应 session id：

   ```bash
   # 注意：DSH 放最后。rock 派发任务给执行器时会注入 $DSH_SHELL（父环境/进程链最外层常是 dsh），
   # 若先判 DSH 会把 codex / opencode 等执行器误识别为 dsh。
   # opencode 用 $OPENCODE_SESSION_ID 判定：opencode 自设的特有变量，比 $OPENCODE 布尔变量更可靠。
   if [ -n "$CODEX_VERSION" ] || [ -n "$CODEX_SESSION_ID" ]; then
     AGENT_NAME=codex; AGENT_SESSION="$CODEX_SESSION_ID"
   elif [ -n "$OPENCODE_SESSION_ID" ]; then
     AGENT_NAME=opencode; AGENT_SESSION="$OPENCODE_SESSION_ID"
   elif [ -n "$DSH_SHELL" ] || [ -n "$DSH_SESSION_ID" ]; then
     AGENT_NAME=dsh; AGENT_SESSION="$DSH_SESSION_ID"
   else
     AGENT_NAME=unknown; AGENT_SESSION=""
   fi
   printf 'AGENT_NAME=%s\nAGENT_SESSION=%s\n' "$AGENT_NAME" "$AGENT_SESSION"
   ```

2. 将 `AGENT_NAME` 写入「基本信息」的 `Agent Name` 字段，`AGENT_SESSION` 写入 `Agent Session` 字段。
3. session id 为空时 `Agent Session` 留空。

## 5. 异常与幂等

- 取不到 session id：`Agent Session` 留空，仅记录 `Agent Name`，并在文档注明「未获取到 session id」。
- 未知 harness：`Agent Name` 记 `unknown`，在 §3 补充该工具映射后重新执行。
- 同一文档多次写入以最新一次为准，不重复追加。
