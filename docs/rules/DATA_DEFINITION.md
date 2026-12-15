# 数据定义规范

本文定义 seagull **数据模型定义**的统一规范，目标是把数据模型与 MongoDB 实现解耦，为平滑迁移到 PostgreSQL 等关系型数据库做准备。

> 本规范是 `TECH_STACK.md` §3「数据定义」的细化与补充；数据模型 / 枚举 / 状态机的**上游真相源**仍为 `docs/product/`。

## 1. 核心规范

### 1.1 独立业务主键 `id`（强制）

每个持久化数据模型（即 `@Schema({ collection: ... })` 的**顶层集合**，而非 `_id: false` 的嵌入子文档）除 MongoDB 默认 `_id` 外，**必须定义独立业务主键 `id`（UUID 格式）**。

```ts
import { v4 as uuidv4 } from 'uuid';

@Schema({ timestamps: true, collection: 'xxx' })
export class Xxx {
  @Prop({ required: true, unique: true, default: () => uuidv4() })
  id: string;
  // ...其余字段
}
```

- `id` 为稳定业务主键，schema 层 `default` 自动生成，创建时无需手动写入。
- `_id` 只是 MongoDB 内部键（ObjectId），迁移到关系库后无对应概念；`id` 对应关系库的 `id`（UUID 主键）。

### 1.2 接口对外只用 `id`（强制）

- 所有接口（DTO / 响应 / 序列化）**只对外暴露 `id`，禁止暴露 `_id`**。
- `_id` 仅用于 MongoDB 内部查询与聚合（如 `findOne({ _id })`、`$group: { _id: ... }`）。

### 1.3 异名 UUID 主键

若模型已有语义化的 UUID 主键（如 `messageId` / `sessionId` / `subscriptionId`），**保留语义字段，同时新增 `id` 作为规范主键，且 `id` 与语义字段取值相同**（同一 UUID 写两个字段）：`id` 供迁移作关系库主键，语义字段保留 wire 协议 / 幂等语义。

> 实现方式：`id` 不设 `default`，用 `pre('validate')` 钩子回填 `id = 语义字段`（避免「两个独立 UUID」的冗余）。

例外：`eventId` 是客户端幂等去重键（非服务端主键），此时 `id`（服务端生成 UUID）与 `eventId` 分离，二者**不同值**。

### 1.4 子文档（嵌入文档）

`@Schema({ _id: false })` 的子文档不是独立集合，**不要求**独立 `id`。

## 2. 约束执行检查点

- [ ] 新增 / 修改顶层 schema 时，是否定义了独立 `id`（UUID）字段？
- [ ] 接口响应是否避免暴露 `_id`？
- [ ] 前端类型 / 渲染是否只依赖 `id`，不再依赖 `_id`？
