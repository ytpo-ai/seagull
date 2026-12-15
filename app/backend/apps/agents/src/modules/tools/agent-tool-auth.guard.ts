import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AgentApiKeyService } from '../agent-api-keys/agent-api-key.service';

const AGENT_API_KEY_PREFIX = 'sk-agent-';

/**
 * 工具执行鉴权：只允许 bot key（`sk-agent-*`，Bearer）。
 * - `resolveAgentByKey` 解析出 agentId / keyId；
 * - project key、内部 HMAC 上下文（`x-user-context`）一律拒绝；
 * - 内部 runtime 也必须经网关出示执行 agent 的 bot key（REQ-0169）。
 */
@Injectable()
export class AgentToolAuthGuard implements CanActivate {
  constructor(private readonly agentApiKeyService: AgentApiKeyService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers.authorization as string | undefined;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token.startsWith(AGENT_API_KEY_PREFIX)) {
      throw new UnauthorizedException('Tool execution requires a bot API key (sk-agent-*)');
    }
    const resolved = await this.agentApiKeyService.resolveAgentByKey(token);
    if (!resolved) {
      throw new UnauthorizedException('Invalid agent API key');
    }
    req.agentToolAuth = {
      mode: 'agent-api-key',
      agentId: resolved.agentId,
      keyId: resolved.keyId,
    };
    return true;
  }
}
