import { registerAs } from '@nestjs/config';

/**
 * 记忆编排层配置（D-031：外部 Mem0 为内容真相源，Mongo 为编排元数据真相源）。
 * M1 接入 Mem0 自托管服务，读 MEM0_* 环境变量。
 */
export default registerAs('memory', () => {
  const timeoutMs = Number(process.env.MEM0_TIMEOUT_MS || 800);
  return {
    mem0: {
      apiUrl: String(process.env.MEM0_API_URL || 'http://localhost:8080').replace(/\/+$/, ''),
      apiKey: process.env.MEM0_API_KEY || '',
      timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 800,
      maxRetries: Number(process.env.MEM0_MAX_RETRIES || 3),
      // 硬性前置（§7.2）：Mem0 遥测默认开启需关闭；此处仅记录，真正开关在 Mem0 服务侧。
      telemetryEnabled: process.env.MEM0_TELEMETRY === 'true',
    },
    recall: {
      // 运行期 recall 超时（默认 800ms）→ 降级不静默（CRITICAL #3）
      timeoutMs: Number(process.env.MEMORY_RECALL_TIMEOUT_MS || 800),
    },
    degraded: {
      alertEnabled: process.env.MEMORY_DEGRADED_ALERT_ENABLED !== 'false',
      // 告警接收人（message-center system_alert 的 receiverId）；留空则仅日志 + 事件发布，不落用户可见消息
      receiverId: process.env.MEMORY_ALERT_RECEIVER_ID || '',
    },
  };
});
