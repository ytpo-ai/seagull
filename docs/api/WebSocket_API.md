# WebSocket API 文档

## 0. 基本信息

| 字段 | 值 |
|------|-----|
| 内部编号 | `ws`（文件名即标识） |
| 所属项目 | seagull |
| Agent Name | dsh |
| Agent Session | session-5c46548c-bdd9-47ae-b3d1-a35e93df0d91 |
| 创建日期 | 2026-03-02 |
| 最后更新 | 2026-12-06 |

## 1. 概述

WS 服务是系统的**实时事件推送层**：订阅 Redis Pub/Sub channel，把各后端服务发布的事件推送给已订阅的前端客户端。单条 WebSocket 连接按 channel 多路复用。

- 服务地址：`ws://localhost:3003/ws`（端口 `WS_PORT`，默认 3003）
- HTTP 健康检查：`GET /api/health`
- 实现位置：`app/backend/apps/ws/src/main.ts`
- 数据流：后端服务 `Redis.publish(channel, message)` → WS 服务订阅 → 转发给订阅该 channel 的前端

## 2. 客户端消息协议

客户端向 `ws://localhost:3003/ws` 发送 JSON（`WsEnvelope`）：

| action | 说明 | 示例载荷 |
|--------|------|---------|
| `subscribe` | 订阅一个 channel | `{ "action": "subscribe", "channel": "<channel>" }` |
| `unsubscribe` | 取消订阅一个 channel | `{ "action": "unsubscribe", "channel": "<channel>" }` |
| `ping` | 心跳探测 | `{ "action": "ping" }` |

## 3. 服务端回包

| 回包 | 触发条件 |
|------|---------|
| `{ "type": "subscribed", "channel": "..." }` | 订阅成功 |
| `{ "type": "unsubscribed", "channel": "..." }` | 取消订阅成功 |
| `{ "type": "pong", "timestamp": <epochMs> }` | 收到 `ping` |
| `{ "type": "error", "message": "Invalid message format" }` | 非 JSON |
| `{ "type": "error", "message": "Missing channel" }` | `subscribe`/`unsubscribe` 缺少 `channel` |

> 未知 action（非 subscribe/unsubscribe/ping）会被忽略，无回包。

## 4. 事件推送（Redis → 前端）

后端服务把事件 `publish` 到 Redis channel，WS 服务将该 channel 的消息推给所有订阅它的前端。转发前对原始消息做一次**包装判定**：

1. **标准消息**：channel 以 `ws:` 开头且 `protocol === 'seagull.ws.v1'` → **原样透传**（不附加 channel）。
2. **可解析的 JSON 对象**（非标准消息）→ 附加 `channel` 字段：`{ ...原消息, channel }`。
3. **JSON 标量 / 非 JSON 字符串** → 包裹为 `{ "channel": "<channel>", "payload": 原值 }`。

> 前端可单连接订阅多个 channel，凭推送包里的 `channel` 字段区分来源。

## 5. 标准消息协议（`seagull.ws.v1`）

标准通道（`ws:` 前缀）承载结构化消息 `WsStandardMessage`（`app/backend/libs/infra/src/ws-message.types.ts`）：

| 字段 | 类型 | 说明 |
|------|------|------|
| `protocol` | string | 固定 `seagull.ws.v1` |
| `messageId` | string | 消息唯一 id（uuid） |
| `level` | `system` \| `user` \| `feature` | 消息层级 |
| `event` | string | 事件名 |
| `timestamp` | string | ISO 时间戳 |
| `source` | string | 消息来源服务 |
| `target` | object | `{ channel, userId?, feature?, entityId? }` |
| `data` | any | 事件载荷 |
| `meta` | object? | 可选元数据 |

## 6. 通道命名

| 类型 | 命名 | 说明 |
|------|------|------|
| 系统级 | `ws:system` | 全局广播 |
| 用户级 | `ws:user:<userId>` | 按用户推送 |
| 功能/实体级 | `ws:feature:<feature>:<entityId>` | 按功能 + 实体推送 |
| 旧通道（legacy） | `meeting:<meetingId>`、`stream:<sessionId>` 等 | 非 `ws:` 前缀，走「附加 channel」包装 |

后端标准消息经 `WsMessageService`（`publishSystemMessage` / `publishUserMessage` / `publishFeatureMessage`）发布。

## 7. 请求 / 响应示例

### 订阅与取消订阅

```json
// → 客户端
{ "action": "subscribe", "channel": "meeting:meet-123" }
// ← 服务端
{ "type": "subscribed", "channel": "meeting:meet-123" }

// → 客户端
{ "action": "unsubscribe", "channel": "meeting:meet-123" }
// ← 服务端
{ "type": "unsubscribed", "channel": "meeting:meet-123" }
```

### 标准消息（`ws:user:<userId>`）

```json
{
  "protocol": "seagull.ws.v1",
  "messageId": "4f8c2d1e-9a3b-4c5d-8e7f-6a5b4c3d2e1f",
  "level": "user",
  "event": "task.assigned",
  "timestamp": "2026-12-06T01:00:00.000Z",
  "source": "agents",
  "target": { "channel": "ws:user:emp-1", "userId": "emp-1" },
  "data": { "taskId": "task-9" }
}
```

### 旧通道（`meeting:<meetingId>`）推送包装

```json
// 后端 publish 的内容（JSON 对象）
{ "type": "summary", "content": "..." }
// WS 服务实际推给前端的包
{ "type": "summary", "content": "...", "channel": "meeting:meet-123" }
```

## 8. 注意事项

- 连接关闭时，WS 服务自动清理该 socket 的全部订阅；同一 channel 在 Redis 层只持有一个订阅（多个 socket 共享）。
- 事件定义见各业务服务（agents / legacy）文档，不在本文档重复维护。
