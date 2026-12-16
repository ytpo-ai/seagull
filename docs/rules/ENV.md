# 环境变量维护规范

本文定义项目环境变量（`.env.example`）的**维护规则**：版本号约定 + 模板整理约定。目标是让环境变量的唯一事实来源是 `.env.example`，`.env` 只由脚本生成，从而支持「部署检查 / 部署初始化」的可追溯与自动化。

> 更详细的操作手册（维护 / 检查 / 初始化三步工作流）见技能 `env-maintenance`（已移入 `app/data/seed/skills/`）。

## 1. 版本号约定（强制）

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

- 一次提交里同时发生多类变更，取最高档 +1（如新增 + 删除 → `major` +1）。
- 版本号与变量变更**一起 commit**，commit message 注明环境变量变更（如 `chore(config): env v1.0.0 → v1.1.0 新增 XXX`）。

## 2. `.env.example` 整理约定

每个变量上方用一行注释标记其类型：

| 标记 | 含义 | 由谁填写 |
|------|------|----------|
| `# [REQUIRED]` | 部署前必须由用户提供 | 用户（`answers.json` 或交互提示） |
| `# [GENERATED]` | 随机密钥 / 密码（`gen=base64|hex|alnum`、`len=N`） | 脚本 |
| `# [DEFAULT]` | 固定默认值 | 脚本 |
| `# [DERIVED]` | 由其他变量派生（`{{VAR}}` / `{{urlencode(VAR)}}`） | 脚本 |

- 分区顺序建议：`REQUIRED` → `GENERATED` → `DERIVED` → `DEFAULT`。
- 交叉引用（如 `MONGODB_URI`、`REDIS_URL` 由密码派生）用 `[DERIVED]` 表达，避免手填易错连接串。

## 3. 生成与部署

- `.env` 一律由脚本从 `.env.example` 生成，**禁止手写 / 手改 `.env`**。deployment 仓库提供 `scripts/generate-env.js`。
- **模板唯一真相源在被部署项目**：`.env.example`（含版本号 + 标记）只维护在被部署项目，deployment 仓库不保留模板副本。
- 被部署项目用 `DEPLOYMENT.md` 的「部署环境变量清单」章节声明「部署项目名 + 环境文件/模板」，脚本据此生成并存储；清单约定见 `docs/rules/DEPLOYMENT.md`。
- deployment 仓库（Github 私有仓库）只**生成 + 存储**结果，不维护模板。

## 4. 约束执行检查点

- [ ] 新增 / 删除 / 调整环境变量时，是否同步更新 `# ENV_VERSION=`？
- [ ] 每个变量上方是否有正确的 `# [类型]` 标记？
- [ ] `.env` 是否只由脚本生成（未手改）？
- [ ] 部署检查 / 初始化时，是否只读 `.env.example`、未读 `.env` 值？
