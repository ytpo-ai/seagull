import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { AgentApiKeyService } from '../agent-api-keys/agent-api-key.service';
import { ToolExecutionContext } from './tool-execution-context.type';
import { unwrapResponseEnvelope } from '../../../../../src/shared/common/utils/unwrap-response-envelope';

/**
 * 内部 runtime 工具调用客户端（REQ-0169）：
 * 内部 agent loop 不再进程内直调 ToolService，改为物理走 HTTP 网关
 * `POST /api/tools/:id/execute`，Bearer 为该执行 agent 的 `sk-agent-*`。
 * 目标默认网关（GATEWAY_SERVICE_URL=3100）；网关按 `sk-agent-*` 透传给 agents 解析。
 */
@Injectable()
export class ToolHttpClient {
  private readonly logger = new Logger(ToolHttpClient.name);
  private readonly gatewayUrl = String(process.env.GATEWAY_SERVICE_URL || 'http://localhost:3100').trim().replace(/\/+$/, '');
  private readonly timeout = Number(process.env.AGENTS_EXEC_TIMEOUT_MS || 120000);

  constructor(private readonly agentApiKeyService: AgentApiKeyService) {}

  async executeTool(
    toolId: string,
    agentId: string,
    parameters: any,
    taskId?: string,
    executionContext?: ToolExecutionContext,
  ): Promise<any> {
    const key = await this.agentApiKeyService.getRuntimeKeyPlaintext(agentId);
    if (!key) {
      throw new Error(`No runtime agent key available for agent ${agentId}`);
    }

    const startedAt = Date.now();
    try {
      const response = await axios.post(
        `${this.gatewayUrl}/api/tools/${encodeURIComponent(toolId)}/execute`,
        { agentId, parameters, taskId, executionContext },
        {
          headers: {
            authorization: `Bearer ${key.plaintext}`,
            'content-type': 'application/json',
          },
          timeout: this.timeout,
        },
      );

      this.logger.log(
        `[tool_http_execute] agentId=${agentId} toolId=${toolId} status=${response.status} latency=${Date.now() - startedAt}ms`,
      );
      return unwrapResponseEnvelope(response.data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      const axiosError = error as { response?: { status?: number; data?: any } };
      this.logger.error(
        `[tool_http_execute_failed] agentId=${agentId} toolId=${toolId} status=${axiosError?.response?.status || 'unknown'} latency=${Date.now() - startedAt}ms error=${message}`,
      );
      throw error;
    }
  }
}
