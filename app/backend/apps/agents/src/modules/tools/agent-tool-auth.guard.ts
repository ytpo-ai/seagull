import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AgentApiKeyService } from '../agent-api-keys/agent-api-key.service';

const AGENT_API_KEY_PREFIX = 'sk-agent-';

/**
 * 工具执行鉴权（REQ-0168）：统一为 bot key / project key 两条外部凭证 + 内部上下文。
 * - bot key（`sk-agent-*`，Bearer）→ `resolveAgentByKey` → agentId（bot 级授权）。
 * - project key（网关转发 `x-project-api-key-context`）→ projectId + allowedAgentIds（项目级授权）。
 * - 内部 HMAC 上下文（`x-user-context`）→ body.agentId（内部 runtime 过渡，REQ-0169 后走 bot key）。
 */
@Injectable()
export class AgentToolAuthGuard implements CanActivate {
  constructor(private readonly agentApiKeyService: AgentApiKeyService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();

    // 1) bot key（sk-agent-*）
    const authHeader = req.headers.authorization as string | undefined;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token.startsWith(AGENT_API_KEY_PREFIX)) {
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

    // 2) project key（网关转发）
    if (req.projectApiKeyContext?.authMode === 'project-api-key') {
      req.agentToolAuth = {
        mode: 'project-api-key',
        agentId: String(req.body?.agentId || '').trim() || undefined,
        projectId: req.projectApiKeyContext.projectId,
        allowedAgentIds: req.projectApiKeyContext.allowedAgentIds || [],
        keyId: req.projectApiKeyContext.keyId,
      };
      return true;
    }

    // 3) 内部 HMAC 上下文
    if (req.userContext) {
      req.agentToolAuth = {
        mode: 'internal-context',
        agentId: String(req.body?.agentId || '').trim() || undefined,
        scopes: ['tool:execute:*'],
      };
      return true;
    }

    throw new UnauthorizedException('Missing authorization context');
  }
}
