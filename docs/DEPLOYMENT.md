# 生产环境部署指南

本文档记录了在 Ubuntu 服务器上部署本项目的完整流程。

## 环境信息

- **操作系统**: Ubuntu 22.04 LTS
- **域名**: `<YOUR_DOMAIN>`（部署时替换为实际域名）

## 部署架构

```
用户 → Nginx (80/443) → Frontend (3000)
                        → Gateway (3100) → 后端微服务
                        → WS (3003)     → WebSocket
```

## 服务端口一览

| 服务 | 端口 | 说明 |
|------|------|------|
| Frontend | 3000 | 前端界面 |
| Legacy | 3001 | 主服务（未拆分模块） |
| Agents | 3002 | Agent管理服务 |
| WS | 3003 | WebSocket服务 |
| Channel | 3006 | 外部渠道网关（飞书等） |
| Gateway | 3100 | API网关入口 |
| MongoDB | 27018 | 数据库 |
| Redis | 6380 | 缓存 |

---

## 部署环境变量清单

> 本段由 deployment 仓库 `generate-env.js` 读取，用于生成并存储部署环境变量；改动物料请同步升级模板版本号。生成时用 `--env` 指定目标环境。

部署项目名：seagull

| 环境 | 环境文件 | 模板 | 说明 |
|---|---|---|---|
| production | `deploy/.env` | `deploy/.env.example` | 基础设施密码（MongoDB / Redis / Mem0，docker-compose `--env-file`） |
| production | `app/backend/.env` | `app/backend/.env.example` | 后端服务环境变量 |

---

## 第一步：环境准备

### 1.1 安装基础依赖

```bash
# 更新系统
apt-get update && apt-get upgrade -y

# 安装 Node.js (使用 nvm)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
nvm install 18

# 安装 Docker (如需容器化部署)
apt-get install -y docker.io docker-compose

# 安装 Nginx
apt-get install -y nginx
```

### 1.2 安装 Certbot (Let's Encrypt)

```bash
apt-get install -y certbot python3-certbot-nginx
```

---

## 第二步：数据库配置

### 2.1 使用 Docker 部署数据库

项目根目录已提供 `docker-compose.yml`（MongoDB / Redis / Mem0 / pgvector，容器名 `seagull-*`）与 `deploy/.env.example` 模板，无需在此新建配置。

```bash
# 1. 准备基础设施密码
cp deploy/.env.example deploy/.env
# 编辑 deploy/.env：填写 MongoDB / Redis / Mem0 密码

# 2. 启动基础设施（Redis 映射为 6380）
docker compose --env-file deploy/.env up -d

# 3. 查看状态
docker compose ps
```

> 对象存储 MinIO 已归属 life_script 子项目独立维护，配置见 `workspace/projects/life_script/apps/backend/.env.example`。

### 2.2 配置后端环境变量

以 `app/backend/.env.example` 为模板创建 `app/backend/.env`（完整变量清单见该文件）：

```bash
cp app/backend/.env.example app/backend/.env
```

关键项说明如下（密码需与 `deploy/.env` 保持一致；特殊字符需 URL 编码）：

```env
# ===== 数据库 / 缓存 =====
# MongoDB（注意 authSource=admin）
MONGODB_URI=mongodb://admin:YOUR_PASSWORD_ENCODED@127.0.0.1:27018/seagull?authSource=admin

# Redis（seagull 映射为 6380）
REDIS_URL=redis://:YOUR_REDIS_PASSWORD_ENCODED@127.0.0.1:6380/5
REDIS_HOST=localhost
REDIS_PORT=6380

# ===== 服务端口与内部路由 =====
PORT=3001
GATEWAY_PORT=3100
AGENTS_PORT=3002
WS_PORT=3003
CHANNEL_PORT=3006
GATEWAY_SERVICE_URL=http://localhost:3100
AGENTS_SERVICE_URL=http://localhost:3002
LEGACY_SERVICE_URL=http://localhost:3001

# ===== 认证 / 加密（生产务必替换为强随机值）=====
JWT_SECRET=your_jwt_secret_here
ENCRYPTION_KEY=your_encryption_key_here_min_16_chars
INTERNAL_CONTEXT_SECRET=replace_with_strong_internal_secret

# ===== 内存服务（Mem0，对应 docker-compose 的 seagull-mem0）=====
MEM0_API_URL=http://localhost:8080
MEM0_TELEMETRY=false

# ……其余变量见 app/backend/.env.example
```

> 注意：`app/backend/.env` 与 `deploy/.env` 均已加入 `.gitignore`，不会入库。

> AI 模型接入的 API Key 通过页面「渠道 / 模型」配置并加密入库，不再通过环境变量注入。

> **已移除的环境变量（2026-12）**：`AGENT_WORKSPACE_ROOT`、`AGENT_DATA_ROOT`（无代码读取；Memo 仅持久化到 MongoDB + Redis）、`TOOLS_AUTH_MODE`、`AGENT_TOOLS_JWT_*`（JWT 工具鉴权已删除）、`TOOLS_AUTH_STRICT_PERMISSIONS`（工具分配校验恒开启）、`LS_JWT_SECRET`（Seagull 已不再验证 LifeScript JWT，外部接入改用 Project Key；LifeScript 自身仍使用自己的同名变量）；`FEISHU_APP_VERIFICATION_TOKEN`、`CODE_VALIDATION_MODE`、`EXECUTOR_WEIGHT_*`（ROLE/TOOL/CAPABILITY/KEYWORD）、`EXECUTOR_MIN_SCORE_THRESHOLD`（无代码读取）；`OPENAI_API_KEY`、`OPENAI_BASE_URL`、`OPENAI_API_BASE`、`OPENAI_TIMEOUT_MS`、`OPENAI_MAX_RETRIES`、`ANTHROPIC_API_KEY`、`GOOGLE_AI_API_KEY`、`MOONSHOT_API_KEY`、`AI_API_ENDPOINT`、`AI_API_KEY`、`AI_TIMEOUT_MS`、`AI_MAX_RETRIES`（旧 AI 配置无消费方，随 `src/config/ai.config.ts` 删除）。工具执行 / MCP 只接受 bot key（`sk-agent-*`）。

> **已移除的环境变量（2026-12-17，LifeScript 跳转登录下线）**：`LIFE_SCRIPT_REDIRECT_TOKEN_TTL_SECONDS`、`LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_WINDOW_SECONDS`、`LIFE_SCRIPT_REDIRECT_TOKEN_RATE_LIMIT_MAX`（Seagull 已移除 redirect-token 签发，`/api/auth/issue-redirect-token` 与 `/api/auth/issue-generic-redirect-token` 下线）；`VITE_LIFE_SCRIPT_ADMIN_URL`（前端 LifeScript 跳转入口已移除）。`LIFE_SCRIPT_BASE_URL` 保留（Gateway `/api/life-script/*` 代理仍在使用）。

---

## 第三步：构建并启动后端服务

### 3.1 安装依赖

```bash
cd app/backend
pnpm install
```

### 3.2 构建

```bash
cd app/backend
pnpm run build
```

> `pnpm run build` 会构建 legacy / gateway / agents / ws / channel 五个应用，产物输出到 `dist/apps/<app>/src/main.js`。

### 3.3 启动各个微服务（生产）

```bash
export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
mkdir -p /tmp/seagull-logs
cd app/backend

# 生产：NODE_ENV=production，nohup 常驻，日志写入 /tmp/seagull-logs/
nohup env NODE_ENV=production node dist/apps/legacy/src/main.js   > /tmp/seagull-logs/legacy.log   2>&1 &
nohup env NODE_ENV=production node dist/apps/gateway/src/main.js  > /tmp/seagull-logs/gateway.log  2>&1 &
nohup env NODE_ENV=production node dist/apps/agents/src/main.js   > /tmp/seagull-logs/agents.log   2>&1 &
nohup env NODE_ENV=production node dist/apps/ws/src/main.js       > /tmp/seagull-logs/ws.log       2>&1 &
nohup env NODE_ENV=production node dist/apps/channel/src/main.js  > /tmp/seagull-logs/channel.log  2>&1 &
```

### 3.4 验证后端服务

```bash
# 检查端口监听
ss -tlnp | grep -E "3001|3002|3003|3006|3100"

# 测试 API
curl http://localhost:3100
```

---

## 第四步：构建并部署前端

### 4.1 安装依赖

```bash
cd app/frontend
pnpm install
```

### 4.2 构建

```bash
cd app/frontend
pnpm run build
```

### 4.3 部署静态文件

```bash
# 前端产物部署到 nginx root 指向的目录（见 deploy/nginx/seagull.conf.template 的 root）
sudo cp -R dist/. /var/www/html/seagull/
```

---

## 第五步：配置 Nginx 反向代理

### 5.1 使用站点配置模板

仓库提供 nginx 站点配置模板 `deploy/nginx/seagull.conf.template`（静态前端 + `/api`、`/ws`、`/v1` 反向代理），部署时复制并按实际域名替换占位符：

```bash
# 1. 复制模板
sudo cp deploy/nginx/seagull.conf.template /etc/nginx/sites-available/seagull

# 2. 编辑 /etc/nginx/sites-available/seagull，将 server_name 的 <YOUR_DOMAIN> 替换为实际域名

# 3. 启用站点
sudo ln -sf /etc/nginx/sites-available/seagull /etc/nginx/sites-enabled/seagull
```

> 模板中 `root` 指向 `/var/www/html/seagull`（前端构建产物部署目录）；后端 `/api`、`/ws`、`/v1` 分别反向代理到 Gateway(3100) 与 WS(3003)。域名与证书路径按实际部署环境填写，勿在本指南中硬编码。

### 5.2 测试并重载 Nginx

```bash
nginx -t
systemctl reload nginx
```

---

## 第六步：配置 HTTPS (Let's Encrypt)

### 6.1 创建 SSL 证书

```bash
# 确保域名已解析到服务器；将 <YOUR_DOMAIN> 替换为实际域名
certbot --nginx -d <YOUR_DOMAIN> --non-interactive --agree-tos --email your-email@example.com
```

### 6.2 验证 HTTPS

```bash
curl https://<YOUR_DOMAIN>
```

### 6.3 自动续期

Certbot 会自动配置续期任务。可手动测试:

```bash
certbot renew --dry-run
```

---

## 生产启动脚本

以下 `start.sh` 用于一键启动基础设施与后端微服务（前端为静态部署，由 nginx 托管）：

```bash
#!/bin/bash
set -e

# 1. 基础设施（MongoDB / Redis / Mem0 / pgvector）
docker compose --env-file deploy/.env up -d
sleep 5

# 2. 后端微服务（生产：nohup 常驻）
export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
mkdir -p /tmp/seagull-logs
cd app/backend
nohup env NODE_ENV=production node dist/apps/legacy/src/main.js   > /tmp/seagull-logs/legacy.log   2>&1 &
nohup env NODE_ENV=production node dist/apps/gateway/src/main.js  > /tmp/seagull-logs/gateway.log  2>&1 &
nohup env NODE_ENV=production node dist/apps/agents/src/main.js   > /tmp/seagull-logs/agents.log   2>&1 &
nohup env NODE_ENV=production node dist/apps/ws/src/main.js       > /tmp/seagull-logs/ws.log       2>&1 &
nohup env NODE_ENV=production node dist/apps/channel/src/main.js  > /tmp/seagull-logs/channel.log  2>&1 &

echo "后端服务已启动（前端静态文件由 nginx 托管）"
```

---

## 验证清单

- [ ] MongoDB 正常运行 (端口 27018)
- [ ] Redis 正常运行 (端口 6380)
- [ ] 所有后端微服务运行中
- [ ] 前端服务运行中 (端口 3000)
- [ ] Nginx 反向代理正常
- [ ] HTTPS 证书已配置
- [ ] 域名解析正常

---

## 常用命令

```bash
# 查看所有运行中的服务端口
ss -tlnp | grep -E "3000|3001|3002|3003|3006|3100"

# 查看 Docker 容器状态
docker compose ps

# 查看 Nginx 状态
systemctl status nginx

# 查看证书信息
certbot certificates

# 重启 Nginx
systemctl restart nginx

# 查看日志
tail -f /var/log/nginx/error.log
```

---

## 常见问题

### 1. MongoDB 连接失败

确保连接字符串包含 `?authSource=admin`:

```env
MONGODB_URI=mongodb://admin:password@localhost:27018/db?authSource=admin
```

### 2. Redis 连接失败

密码中的特殊字符需要 URL 编码:

- `@` → `%40`
- `/` → `%2F`

### 3. 前端 403 错误

在 `vite.config.ts` 中添加 `allowedHosts`:

```typescript
server: {
  allowedHosts: ['your-domain.com'],
  // ...
}
```
