# Development: REQ-0003_MEM0_INTEGRATION（部署落地 + adapter 对齐 v2.2.1）

> 关联 Plan：`docs/plan/SEAGULL_CP_M1_MEM0_INTEGRATION_PLAN.md` · Requirement：`docs/requirement/REQ-0003_MEM0_INTEGRATION.md`
## 基本信息

| 字段 | 值 |
|------|-----|
| 文档编号 | REQ-0003_DEVELOPMENT |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session |  |

## 1. 结论

Mem0 自托管服务已真正跑通并连上 adapter 验证：

- 部署方式选 **② 从源码构建当前版 mem0ai/mem0（v2.2.1）**，镜像 `seagull-mem0:latest`。
- LLM + embedder 用 **阿里云百炼 DashScope（国内端点）**：`qwen-plus` + `text-embedding-v3`（1024 维）。
- 后端 `Mem0Provider` 已对齐 v2.2.1 REST API，单测 + 真实集成（write/recall/forget）全部通过。

## 2. 关键决策与发现

| 项 | 结论 |
|---|---|
| 版本 | 当前版 mem0 = **v2.2.1**（2026-11-06），旧官方镜像 0.1.117 已废弃 |
| 图存储 | v2.2.1 核心**已彻底移除 Neo4j**（`graph_store` 零引用），默认 pgvector-only，旧镜像的硬编码 Neo4j 问题不复存在 |
| API 变更 | v2.2.1 REST 从 `/v2/*` 改为 `/memories` + `/search`（`top_k`），**无 `/health`**，add 返回 `{results:[…]}` |
| 密钥 | 阿里云百炼 key 仅**国内端点** `dashscope.aliyuncs.com` 生效（`dashscope-intl` 401） |
| embedding 维度 | `text-embedding-v3` 产出 1024 维，pgvector 默认 1536 维，必须显式对齐 |

## 3. 实现改动

### 3.1 部署（源码构建）

- `deploy/mem0/upstream/`：浅克隆上游仓库（已 `.gitignore`）。
- `deploy/mem0/upstream/server/Dockerfile.local`：以仓库根为 build context，本地源码装 `mem0ai==2.2.1` + server 依赖；CMD `alembic upgrade head && uvicorn`。
- `deploy/mem0/upstream/server/main.py` 打 2 处 patch：
  1. 新增 `GET /health`（上游无健康端点，adapter 需要）+ 加入 `SKIPPED_REQUEST_LOG_PATHS`；
  2. 新增 `MEM0_EMBEDDING_DIMS` 环境变量，贯通 `vector_store.config.embedding_model_dims` 与 `embedder.config.embedding_dims`（默认 1536，本次设 1024）。
- `docker-compose.yml`：`mem0` 服务改为 `build`（Dockerfile.local），env 配 DashScope 国内 base + `qwen-plus` + `text-embedding-v3` + `MEM0_EMBEDDING_DIMS=1024` + pgvector + `AUTH_DISABLED=true` + 遥测关 + `mem0_history` 卷；app-db 复用 `mem0` 库（本地简化）。
- 根 `.env`（gitignored）：`MEM0_OPENAI_API_KEY=<百炼 key>`，compose 用 `${MEM0_OPENAI_API_KEY}` 插值。

### 3.2 Adapter 对齐 v2.2.1（`mem0.provider.ts` + spec）

| 项 | 旧（/v2） | 新（v2.2.1） |
|---|---|---|
| recall | `POST /v2/memories/search` + `limit` | `POST /search` + `top_k` |
| write | `POST /v2/memories` | `POST /memories` |
| forget | `DELETE /v2/memories/{id}` | `DELETE /memories/{id}` |
| health | `/health`、`/v2/health` | `/health`（server 补的端点） |
| add 响应 | 扁平数组 `[{id}]` | `{results:[{id}]}` |
| scoreDetail | `explanation.cosine_similarity` | `score_details.semantic_score`（回退 `score`） |

单测 `mem0.provider.spec.ts` 同步更新（断言新端点 + `top_k` + 新响应解析），4 用例通过。

## 4. 部署要点（国内网络）

- Docker 客户端状态目录重定位到工作区 `DOCKER_CONFIG=$PWD/.docker-config`（绕过 `~/.docker` 的沙箱写限制）。
- base 镜像走 `docker.1ms.run` 镜像源；pip 走阿里云 PyPI 镜像（`PIP_INDEX_URL`），直连 Docker Hub/PyPI 被墙。
- 旧镜像残留在 `mem0` 库的 `memories` 表是 `vector(1536)`，需删表/重建为 `vector(1024)`（`add` 会先 `search` 去重，不能只删表等 `insert` 自建）。

## 5. 验证结果

- `GET /health` → 200；`POST /memories`（add，LLM 抽取 + embedding + pgvector）→ 200；`POST /search`（`explain=true` 返回 `score_details`）→ 200；`DELETE /memories/{id}` → 200。
- 真实 adapter 集成：`health ok`、`write→recall(score 0.568 / cosine 0.568)→forget` 全通。

## 6. 遗留 / 待确认

- team/org scope 的 recall filter 键用 `metadata.project_id` / `metadata.org_id`，但 write 侧只写 `metadata.scope_type` / `metadata.scope_id`，二者命名不一致（self scope 走 `user_id` 已通）。需结合 scope 语义确认 team/org 的 filter 键，属后续独立事项。
- 生产部署建议：app-db（`APP_DB_NAME`）独立 `mem0_app` 库 + `AUTH_DISABLED=false` + JWT/API Key。
