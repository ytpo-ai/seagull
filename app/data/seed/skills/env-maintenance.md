---
name: env-maintenance
description: 环境变量（.env.example）维护 / 部署检查 / 部署初始化技能。规范 .env.example 的版本号与标记约定；在 deployment 仓库里对比「项目环境变量」与「部署环境变量」，发现版本升级或变量差异时提示补齐；初始化未部署项目时自动整理模板并运行脚本生成 .env。触发词：环境变量、env、.env.example、检查环境变量、初始化部署、部署初始化。
tags:
  - env
  - env-example
  - deployment
  - versioning
  - ops
metadata:
  author: dsh
  version: "0.1.0"
  language: zh-CN
  applies_to:
    - deployment
    - seagull
  risk_level: low
---

# 环境变量维护 / 部署检查 / 部署初始化

本技能把「环境变量维护 → 部署检查 → 部署初始化」这条链路固化为统一约定。核心目标：**环境变量的唯一事实来源是 `.env.example`（带版本号 + 标记），`.env` 只由脚本生成**，agent 全程不读 `.env` 值、不手改 `.env`。

## 1. 触发场景

- **维护**：在正常项目里新增 / 删除 / 调整环境变量，需要整理 `.env.example` 并升级版本号。
- **检查**：部署时用户说「帮我检查 xxx 项目的环境变量」——对比项目与部署两侧的环境变量，发现差异或版本升级时提示补齐。
- **初始化**：部署时用户说「帮我初始化 xxx 项目」（deployment 仓库尚无该项目）——自动整理模板并生成初始 `.env`。

## 2. 核心概念：两侧环境变量

| 侧 | 位置 | 内容 |
|---|---|---|
| **项目侧**（正常项目仓库） | 项目内的 `.env.example`（如 `app/backend/.env.example`、`deploy/.env.example`） | 变量清单、标记、默认值、**版本号** |
| **部署侧**（deployment 仓库） | `workspace/projects/deployment/<项目>/deploy/.env.example` 与 `app/backend/.env.example`，以及由脚本生成的 `.env` | 生产部署用的模板与真实值 |

- 项目侧 `.env.example` 是**上游真相源**；部署侧 `.env.example` 是它的**生产部署镜像**（版本号跟随项目侧）。
- 两侧 `.env.example` 都**不含真实密钥**，可安全读取；`.env` 含真实密钥，**禁止读取**。

## 3. 版本号约定（强制）

每个 `.env.example` 首部必须有一行版本号注释：

```
# ENV_VERSION=1.2.0
```

版本采用 **语义化 semver `major.minor.patch`**，变更时按下面规则升级：

| 变更类型 | 版本变化 |
|---|---|
| 删除变量 | `major` +1 |
| 重命名变量 | `major` +1 |
| 改变变量必填性质（`[REQUIRED]` ↔ `[GENERATED]`/`[DEFAULT]`/`[DERIVED]`） | `major` +1 |
| 新增变量 | `minor` +1 |
| 调整默认值 | `patch` +1 |
| 仅改注释 / 标记说明（不影响值） | `patch` +1 |

> 一次提交里同时发生多类变更，取最高档 +1（如新增 + 删除 → `major` +1）。

## 4. `.env.example` 整理约定

每个变量上方用一行注释标记其类型，脚本据此生成 `.env`：

| 标记 | 含义 | 由谁填写 |
|------|------|----------|
| `# [REQUIRED]` | 部署前必须由用户提供 | 用户（`answers.json` 或交互提示） |
| `# [GENERATED]` | 随机密钥 / 密码（`gen=base64|hex|alnum`、`len=N`） | 脚本 |
| `# [DEFAULT]` | 固定默认值 | 脚本 |
| `# [DERIVED]` | 由其他变量派生（`{{VAR}}` / `{{urlencode(VAR)}}`） | 脚本 |

分区顺序建议：`REQUIRED` → `GENERATED` → `DERIVED` → `DEFAULT`，文件首部写 `# ENV_VERSION=`。

## 5. 工作流 A：维护 `.env.example`（正常项目）

1. 读当前 `.env.example`，确认现有版本号与变量清单。
2. 增 / 删 / 改变量时，**同步**：
   - 更新 / 新增对应变量的 `# [类型]` 标记与描述；
   - 按 §3 规则升级 `# ENV_VERSION=`。
3. 交叉引用的一致性（如 `MONGODB_URI`、`REDIS_URL` 由密码派生）用 `[DERIVED]` 表达，避免手填易错的连接串。
4. 版本号与变量变更**一起 commit**，commit message 注明环境变量变更（如 `chore(config): env v1.0.0 → v1.1.0 新增 XXX`）。

## 6. 工作流 B：检查（deployment 仓库）

用户：「帮我检查 xxx 项目的环境变量」。

1. **定位两侧文件**（都读 `.env.example`，不读 `.env`）：
   - 项目侧：xxx 项目仓库里的 `.env.example`（`deploy/.env.example`、`app/backend/.env.example`）。
   - 部署侧：`workspace/projects/deployment/xxx/...` 下的同名 `.env.example`。
2. **对比**：
   - 版本号：项目侧 `ENV_VERSION` vs 部署侧 `ENV_VERSION`。
   - 变量清单：逐个文件 diff 变量名（忽略值）；标出「部署侧缺失」「部署侧多余」「必填性质变化」。
3. **输出差异报告**，逐条列出需要处理的事项；若存在版本升级或变量差异，**提示用户补齐**新 / 变化的 `[REQUIRED]` 项取值（域名、路径、外部 API Key 等），**不得擅自使用默认值**。
4. 若两侧一致，报告「无需更新」。
5. 需要落地时，走工作流 A 更新部署侧 `.env.example`，再按 §7 用脚本重新生成 `.env`（默认不覆盖，需 `--force`，注意轮换密钥风险）。

## 7. 工作流 C：初始化（deployment 仓库）

用户：「帮我初始化 xxx 项目」（deployment 仓库尚无该项目目录）。

1. 读 xxx 项目的部署文档（如 `docs/DEPLOYMENT.md` / 项目 `DEPLOYMENT.md`）与项目侧 `.env.example`。
2. 在 `workspace/projects/deployment/<项目>/` 下建立目录结构，复制项目侧 `.env.example` 为部署侧 `.env.example`（保留 `# ENV_VERSION=` 与标记）。
3. 就 `[REQUIRED]` 项**向用户确认**取值，写入本地 `answers.json`（不入库）。
4. 运行生成脚本生成初始 `.env`：
   ```bash
   node scripts/generate-env.js --project <项目> --answers answers.json --yes
   ```
5. 输出摘要（只列变量名与类型，不回显密钥值）。

## 8. 生成脚本

deployment 仓库根目录提供 `scripts/generate-env.js`（Node.js，无依赖）：

```bash
node scripts/generate-env.js --project <name>            # 交互式
node scripts/generate-env.js --project <name> --answers answers.json --yes   # 非交互
node scripts/generate-env.js --project <name> --answers answers.json --yes --dry-run  # 预览
```

- `[GENERATED]` 随机生成；`[DEFAULT]` 用模板字面量；`[DERIVED]` 做模板替换（含 URL 编码）。
- **默认拒绝覆盖已存在的 `.env`**；`--force` 才覆盖（会轮换 `ENCRYPTION_KEY` 等，可能永久破坏已加密数据，覆盖前必须提示用户确认）。

## 9. 红线与异常

- **只读 `.env.example`，禁止读 `.env` 的值**（变量名需要时也只能从 `.env.example` 取）。
- 密钥 / 密码 / token 值**不得写入对话、日志、commit message**。
- 项目侧与部署侧 `.env.example` 版本号不一致时，以**项目侧为上游真相源**，先确认再同步，不反向覆盖项目侧。
- 生成脚本 `--force` 覆盖前，必须就加密密钥轮换的影响向用户确认。
