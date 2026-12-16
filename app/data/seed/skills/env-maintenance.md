---
name: env-maintenance
description: 被部署项目的环境变量与部署文档标准化技能。帮 agent 把项目的 .env.example（版本号 + 标记）与 DEPLOYMENT.md（「部署环境变量清单」章节）整理成统一规范，供 deployment 仓库脚本读取生成。不负责 deployment 仓库的生成与存储。触发词：环境变量、env、.env.example、DEPLOYMENT.md、部署文档、环境变量清单、标准化。
tags:
  - env
  - env-example
  - deployment-doc
  - versioning
metadata:
  author: dsh
  version: "0.3.0"
  language: zh-CN
  applies_to:
    - seagull
  risk_level: low
---

# 被部署项目环境变量与部署文档标准化

本技能只负责一件事：帮 agent 把「被部署项目」的**环境变量模板**与**部署文档**标准化，使其可被 deployment 仓库的脚本读取生成。本技能**不涉及** deployment 仓库的生成 / 存储 / 脚本操作。

## 1. 触发场景

- 为项目首次整理 `.env.example` 与 `DEPLOYMENT.md`。
- 新增 / 删除 / 调整环境变量，需要同步模板标记、版本号与清单。

## 2. 版本号约定（强制）

每个 `.env.example` 首部必须有一行版本号注释：

```
# ENV_VERSION=1.2.0
```

版本采用**语义化 semver `major.minor.patch`**，变更时按下面规则升级：

| 变更类型 | 版本变化 |
|---|---|
| 删除变量 | `major` +1 |
| 重命名变量 | `major` +1 |
| 改变变量必填性质（`[REQUIRED]` ↔ `[GENERATED]`/`[DEFAULT]`/`[DERIVED]`） | `major` +1 |
| 新增变量 | `minor` +1 |
| 调整默认值 | `patch` +1 |
| 仅改注释 / 标记说明（不影响值） | `patch` +1 |

> 一次提交里同时发生多类变更，取最高档 +1。

## 3. `.env.example` 整理约定

每个变量上方用一行注释标记其类型，脚本据此生成 `.env`：

| 标记 | 含义 | 由谁填写 |
|------|------|----------|
| `# [REQUIRED]` | 部署前必须由用户提供 | 用户（`answers.json` 或交互提示） |
| `# [GENERATED]` | 随机密钥 / 密码（`gen=base64|hex|alnum`、`len=N`） | 脚本 |
| `# [DEFAULT]` | 固定默认值 | 脚本 |
| `# [DERIVED]` | 由其他变量派生（`{{VAR}}` / `{{urlencode(VAR)}}`） | 脚本 |

- 分区顺序建议：`REQUIRED` → `GENERATED` → `DERIVED` → `DEFAULT`。
- 交叉引用（如 `MONGODB_URI`、`REDIS_URL` 由密码派生）用 `[DERIVED]` 表达，避免手填易错连接串。
- 模板按环境分目录组织（如 `production/deploy/.env.example`、`test/deploy/.env.example`），每套模板独立带版本号。

## 4. DEPLOYMENT.md 清单约定

被部署项目的 `DEPLOYMENT.md`（根目录或 `docs/DEPLOYMENT.md`）须含独立章节 `## 部署环境变量清单`，声明要生成哪些环境文件：

```markdown
## 部署环境变量清单

部署项目名：seagull

| 环境 | 环境文件 | 模板 | 说明 |
|---|---|---|---|
| production | `deploy/.env` | `production/deploy/.env.example` | 基础设施密码 |
| production | `app/backend/.env` | `production/app/backend/.env.example` | 后端服务环境变量 |
| test | `deploy/.env` | `test/deploy/.env.example` | 基础设施密码（测试） |
| test | `app/backend/.env` | `test/app/backend/.env.example` | 后端服务环境变量（测试） |
```

- `部署项目名`：deployment 仓库按此名建目录存储。
- `环境`：目标环境（`production` / `test` / 自定义）。
- `环境文件`：部署产物路径；`模板`：项目内 `.env.example` 相对路径。
- 完整约定见 `docs/rules/DEPLOYMENT.md`。

## 5. 工作流：标准化被部署项目

1. 确认项目的 `.env.example`（如 `deploy/.env.example`、`app/backend/.env.example`）与 `DEPLOYMENT.md`。
2. 按 §2 / §3 整理 `.env.example`：每个变量加 `# [类型]` 标记、首部加 `# ENV_VERSION=`、按分区排序。
3. 按 §4 整理 `DEPLOYMENT.md`：提取「部署环境变量清单」独立章节，声明部署项目名 + 四列表格（环境 / 环境文件 / 模板 / 说明）。
4. 增 / 删 / 改变量时，**同步**升级版本号并更新清单表格。
5. 版本号 / 清单与变量变更一起 commit。

## 6. 红线与检查点

- 模板必须带 `# ENV_VERSION=` 与 `# [类型]` 标记，否则脚本无法解析。
- 清单四列（环境 / 环境文件 / 模板 / 说明）顺序固定，`模板` 路径必须真实存在。
- 环境变量变更未升级版本号、未同步清单，视为未完成标准化。
- 本技能只改「被部署项目」侧文件，不操作 deployment 仓库。
