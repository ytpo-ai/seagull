# DEPLOYMENT.md 编写规范

本文定义项目 `DEPLOYMENT.md` 的统一编写规范。`DEPLOYMENT.md` 是「被部署项目」提供给 deployment 仓库的**部署契约**：deployment 仓库的 `generate-env.js` 读取其中的「部署环境变量清单」章节，据此生成并存储生产环境变量。

## 1. 定位

- `DEPLOYMENT.md` 放在被部署项目内（仓库根 `DEPLOYMENT.md` 或 `docs/DEPLOYMENT.md`，脚本两者都识别）。
- 完整的部署步骤（依赖安装、构建、服务启动、Nginx、证书等）可继续写在本文件，但**环境变量必须提取到独立章节**（见 §2），不得散落在各步骤里。
- 环境变量模板（`.env.example`）本身遵守 `docs/rules/ENV.md` 的「版本号 + 标记」约定。

## 2. 部署环境变量清单（独立章节，强制）

在 `DEPLOYMENT.md` 中放置一个独立章节，**heading 固定为 `## 部署环境变量清单`**，内容包含：

1. **部署项目名**：一行 `部署项目名：<name>`。deployment 仓库按此名建立目录存储生成结果；未声明则脚本报错。
2. **环境文件清单**：Markdown 表格，列固定为 `环境` / `环境文件` / `模板` / `说明`（四列，顺序不可变）。
   - `环境`：目标环境标识（`production` / `test` / 自定义），生成时用 `--env` 指定。
   - `环境文件`：部署产物在 deployment 仓库中的相对路径（如 `deploy/.env`、`app/backend/.env`）；生成结果存到 `<项目名>/<环境>/<环境文件>`。
   - `模板`：**本仓库内** `.env.example` 的相对路径（相对被部署项目根），建议按环境分目录（如 `production/deploy/.env.example`、`test/deploy/.env.example`）。

示例：

```markdown
## 部署环境变量清单

> 本段由 deployment 仓库 `generate-env.js` 读取；改动物料请同步升级模板版本号。

部署项目名：seagull

| 环境 | 环境文件 | 模板 | 说明 |
|---|---|---|---|
| production | `deploy/.env` | `production/deploy/.env.example` | 基础设施密码（docker-compose `--env-file`） |
| production | `app/backend/.env` | `production/app/backend/.env.example` | 后端服务环境变量 |
| test | `deploy/.env` | `test/deploy/.env.example` | 基础设施密码（测试环境） |
| test | `app/backend/.env` | `test/app/backend/.env.example` | 后端服务环境变量 |
```

## 3. 约定

- 清单里每个「环境文件」都必须能由「模板」完整生成：`[REQUIRED]` 项部署前向用户确认，`[GENERATED]` / `[DERIVED]` / `[DEFAULT]` 由脚本生成。
- 环境变量一旦变更（增 / 删 / 改），按 `docs/rules/ENV.md` 升级对应 `.env.example` 的 `# ENV_VERSION=`。
- 「模板」路径必须真实存在，脚本会校验；写错则生成失败。

## 4. 约束执行检查点

- [ ] 环境变量是否集中在「部署环境变量清单」章节，未散落在步骤正文？
- [ ] 是否声明了「部署项目名」？
- [ ] 表格四列（环境 / 环境文件 / 模板 / 说明）是否齐全、顺序正确、模板路径存在？
- [ ] 每个目标环境（production / test / 自定义）是否都有对应的模板与清单行？
- [ ] 变更环境变量后是否同步升级模板 `# ENV_VERSION=`？
