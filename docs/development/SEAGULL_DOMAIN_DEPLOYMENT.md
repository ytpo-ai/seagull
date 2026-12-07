# SEAGULL_DOMAIN_DEPLOYMENT

## 1. 基本信息

| 字段 | 值 |
|------|-----|
| 部署日期 | 2026-11-12 |
| 域名 | https://seagull.designbyme.cn |
| 服务器 | 阿里云 43.106.85.121（Ubuntu，与 designbyme.cn 同机） |
| 管理员账号 | admin@seagull.dev（FOUNDER） |
| HTTPS | Let's Encrypt，有效期至 2027-02-10，自动续期 |
| 状态 | 已完成 |

## 2. 部署架构

```
用户 → Nginx (443/80) → 前端静态 /var/www/seagull
                      → /api/*  → Gateway (3100) → legacy (3001) / agents (3002)
                      → /ws     → WS (3003)
```

## 3. 端口规划（与同机服务隔离）

同机运行 `team-llm-gateway`（现域名为 `llm-gateway.designbyme.cn`，后端占 3021 / Redis 占 6379）与 `new-api`（占 3000）。为避开冲突，seagull 将 Redis 重映射为 6380；legacy 最初避开 3001 用 3011，后因 team-llm-gateway 后端迁至 3021，legacy 恢复为默认 3001。

| 服务 | 端口 | 说明 |
|------|------|------|
| MongoDB | 27017 | 容器 `seagull-mongodb`，独立 |
| Redis | **6380** | 容器 `seagull-redis`，避开 6379 |
| legacy | 3001 | 默认端口（team-llm-gateway 后端已迁至 3021） |
| gateway | 3100 | 前端 /api 统一入口 |
| agents | 3002 | |
| ws | 3003 | WebSocket |
| channel | 3006 | 飞书接入（默认禁用） |
| 前端 | 静态 | nginx 直接托管 `/var/www/seagull` |

## 4. 改动文件清单

| 文件 | 类型 | 说明 |
|------|------|------|
| `docker-compose.seagull.yml` | 新增 | 独立 MongoDB/Redis 基础设施 |
| `.env.seagull` | 新增 | 基础设施密码（已加入 .gitignore） |
| `app/backend/.env` | 新增 | 后端全量环境变量（已加入 .gitignore） |
| `app/backend/pnpm-workspace.yaml` | 新增 | pnpm allowBuilds 审批（@nestjs/core 等） |
| `app/frontend/pnpm-workspace.yaml` | 新增 | pnpm allowBuilds 审批（esbuild） |
| `app/frontend/.env.production` | 新增 | VITE_API_URL=/api、VITE_WS_URL=wss://…/ws |
| `app/frontend/vite.config.ts` | 修改 | allowedHosts 增加 seagull.designbyme.cn |
| `deploy/nginx/seagull.designbyme.cn.conf` | 新增 | nginx 站点配置（静态 + /api + /ws） |
| `.gitignore` | 修改 | 增加 .env.seagull |

## 5. 验证结果

- [x] 前端页面 HTTPS 200
- [x] API 健康检查（gateway→legacy→Mongo 全链路）
- [x] 登录接口返回 JWT（admin@seagull.dev）
- [x] WebSocket `wss://…/ws` 握手 + subscribe 成功
- [x] HTTP→HTTPS 301 重定向

## 6. 管理与运维命令

```bash
# 基础设施（Docker）
sudo docker compose -f docker-compose.seagull.yml --env-file .env.seagull up -d
sudo docker compose -f docker-compose.seagull.yml ps

# 后端服务（需 source nvm）
export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
cd app/backend
nohup env NODE_ENV=production node dist/apps/legacy/src/main.js > /tmp/seagull-logs/legacy.log 2>&1 &
nohup env NODE_ENV=production node dist/apps/gateway/src/main.js > /tmp/seagull-logs/gateway.log 2>&1 &
nohup env NODE_ENV=production node dist/apps/agents/src/main.js > /tmp/seagull-logs/agents.log 2>&1 &
nohup env NODE_ENV=production node dist/apps/ws/src/main.js > /tmp/seagull-logs/ws.log 2>&1 &
nohup env NODE_ENV=production node dist/apps/channel/src/main.js > /tmp/seagull-logs/channel.log 2>&1 &

# 前端构建 + 部署
cd app/frontend && pnpm run build
sudo cp -R dist/. /var/www/seagull/

# 重新签发证书（如 DNS 变更）
sudo certbot --nginx -d seagull.designbyme.cn
```

> 说明：后端服务当前为 nohup 启动，机器重启后需手动拉起（Mongo/Redis 容器带 restart:always 会自恢复）。如需开机自启可后续配置 systemd。

## 7. 踩坑记录

1. **pnpm 12 构建脚本拦截（ERR_PNPM_IGNORED_BUILDS）**：esbuild / @nestjs/core / msgpackr-extract / protobufjs 的 postinstall 被默认拦截，导致 vite build 与原生依赖缺失。解决：`pnpm approve-builds --all`（写入 pnpm-workspace.yaml 的 allowBuilds）。
2. **docker-compose v1 不存在**：本机只有 `docker compose` v2（v5.x），仓库脚本里的 `docker-compose` 命令需改为 `docker compose`。
3. **端口冲突**：legacy 3001 与 Redis 6379 被同机 team-llm-gateway 占用，最初将 legacy 重映射为 3011、Redis 重映射为 6380。后 team-llm-gateway 后端迁至 3021 后，legacy 恢复为默认 3001（同步 `PORT`、`LEGACY_SERVICE_URL` 环境变量）。
4. **仓库 start.sh 端口硬编码**：`app/start.sh`/`backend/start.sh` 硬编码 3001/3100 等端口，未直接复用，改为手动按 dist 产物启动。
5. **DNS 解析延迟**：seagull.designbyme.cn 在部署初期为 NXDOMAIN，需在阿里云 DNS 添加 A 记录 `seagull → 43.106.85.121` 后证书才能签发。
