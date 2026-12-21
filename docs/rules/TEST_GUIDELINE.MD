# API 接口测试与编排验证指南

本文档沉淀了在测试 Orchestration 增量编排等后端功能时总结的经验教训，避免在后续测试中重复踩坑。

---

## 0. 鉴权前置：先向用户索取测试 Token

### 规则

- 只要涉及需要鉴权的接口测试（例如带 `Authorization: Bearer ...` 的请求），**在发起请求前主动向用户索取测试 token**。
- 如果用户未提供 token，不要自行假设、伪造或复用不确定来源的历史 token。
- 拿到 token 后再执行接口验证，并在命令中使用占位方式避免明文扩散（如 `Bearer <USER_TEST_TOKEN>`）。

### 建议话术

- `为避免鉴权失败，请提供本次接口测试使用的 Bearer 测试 token。`

---

## 1. 网络环境：必须通过 Gateway 测试

### 教训

直接 `curl http://localhost:3001/api/...` 或 `curl http://127.0.0.1:3001/api/...` 会被本机 **socks5 代理** (`ALL_PROXY=socks5://127.0.0.1:7890`) 拦截，导致 HTTP_CODE=000（connection refused / timeout）。即使 `lsof` 确认端口在监听，curl 仍然无法连通。

### 正确做法

- **始终通过 Gateway (端口 3100) 测试所有 API 接口**，不要直接访问 3001/3002/3003/3004。
- curl 命令加 `--noproxy '*'` 绕过代理：
  ```bash
  curl -s --noproxy '*' "http://127.0.0.1:3100/api/orchestration/plans" \
    -H "Authorization: Bearer <token>"
  ```
- 启动服务时需确保 gateway 也启动：
  ```bash
  cd backend && bash start.sh development -p 3100
  ```

### Gateway 路由规则速查

| URL 前缀 | 目标服务 | 端口 |
|-----------|----------|------|
| `/api/agents/*`, `/api/tools/*`, `/api/skills/*`, `/api/prompt-registry/*` 等 | Agents | 3002 |
| `/api/ei/*`, `/api/engineering-intelligence/*` | EI | 3004 |
| 其他所有 `/api/*`（包括 `/api/orchestration/*`） | Legacy | 3001 |

---

## 2. 服务启动：最小启动集合

启动命令：
```bash
cd backend
bash start.sh development -p 3100   # gateway 优先启动
bash start.sh development -p 3001   # legacy
bash start.sh development -p 3002   # agents
```

---

## 3. 代码热更新：watch 模式不可靠，改动后必须 reload

### 教训

修改 `planner.service.ts` 后依赖 `--watch` 自动重编译，但实际测试时 plan 在 reload 之前就已经跑完了（增量编排执行极快，3 轮重试在几秒内完成），导致新代码根本没生效。

### 正确做法

1. 修改代码后，**先 reload 服务再创建测试 plan**：
   ```bash
   cd backend && bash reload.sh development -p 3001
   ```
2. reload 完成后验证新代码已生效（检查 dist 产物）：
   ```bash
   strings backend/dist/apps/legacy/src/modules/orchestration/planner.service.js | grep "<关键特征字符串>"
   ```
3. **不要依赖 `autoGenerate=true` 的异步触发来测试**——plan 创建后编排会立即启动，如果代码未热更新完毕，编排可能在旧代码上跑完。

---
