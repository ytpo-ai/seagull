# 技术栈规则（项目设计 + 测试验收）

本文件定义**本项目**的技术栈相关规则，覆盖 Agent 核心职责中的「四、项目设计规则约束」与「五、测试与验收标准」。

> 说明：`AGENTS.md` 为跨项目通用协议，职责 1~3 通用、职责 4~5 技术栈相关。技术栈相关规则按项目独立维护于本文件；复用 `AGENTS.md` 时，仅需替换本文件即可适配不同项目。

## 1. 技术栈

- 后端：Nest.js + TypeScript + MongoDB（Mongoose），monorepo 微服务拆分
- 前端：React 18 + TypeScript + Tailwind CSS + Zustand + React Query + Vite
- 架构与微服务边界：`docs/architecture/ARCHITECTURE.md`、`docs/architecture/MICROSERVICES_MIGRATION.md`

## 2. 命名与代码风格

- 组件 PascalCase；函数/变量 camelCase；常量 UPPER_SNAKE_CASE；文件 kebab-case
- 后端使用装饰器模式（Nest.js 风格）；前端使用函数式组件 + React Hooks
- 前端设计遵循 `docs/guide/FRONTEND_GUIDELINE.md` 与 `docs/rules/UI.md`；后端遵循 `docs/guide/BACKEND_GUIDELINE.md`

## 3. 数据定义

- 数据模型/枚举/状态机以 `docs/product/` 为上游真相源
- 修改数据模型须同步更新对应文档与 API 文档
- 密码加密存储（bcrypt 等）；用户输入必须校验与清理

## 4. 项目启动

- 执行任何 Node.js / pnpm 命令前，先初始化 nvm：`export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"`
- 完整启动步骤、端口、环境变量见 `README.md`。微服务端口速查：frontend 3000 / legacy 3001 / agents 3002 / ws 3003 / gateway 3100 / channel 3006（前端统一走 gateway 3100 访问后端）

## 5. 项目特定红线

- 未经用户明确要求，不得新增独立前端工程或迁出主前端
- API Keys 必须使用环境变量，不得硬编码

## 6. 测试要求

- 新功能必须包含测试；修改功能时更新相关测试；覆盖率不降低
- 后端 Jest；前端 Playwright E2E（`npm run test:e2e`）
- API 接口测试与编排验证的踩坑经验见 `docs/rules/TEST_GUIDELINE.MD`（鉴权 token、gateway 端口、最小启动集合、reload 等）

## 7. 质量检查（提交前必须运行）

- 后端：`npm run lint` 与 `npm run typecheck`
- 前端：`npm run lint` 与 `npm run build`
- 发现问题 → 先修复 → 重跑 → 通过后再提交

## 8. 验收标准

- requirement 验收条件全部满足 → 状态置 `done`
- 测试 + lint/typecheck/build 通过 → 才能 merge（见 `GIT_WORKFLOW.MD` 安全红线）

## 9. 任务收尾检查点

每个任务完成后主动检查：

1. 文档是否需要更新？
2. 是否需要提交代码？
3. 代码质量是否达标（lint / typecheck / test）？
