import {
  Injectable,
  NestMiddleware,
  UnauthorizedException,
} from '@nestjs/common';
import { decodeUserContext, verifyEncodedContext } from '@libs/auth';

/**
 * 内部上下文中间件：
 * - 默认要求 HMAC 签名的 `x-user-context`（内部跨服务调用）。
 * - 工具执行端点（POST /api/tools/:id/execute）由 bot key（`sk-agent-*`，Bearer）或
 *   project key（网关转发 `x-project-api-key-context`）鉴权，豁免 HMAC（REQ-0168）。
 */
@Injectable()
export class InternalContextMiddleware implements NestMiddleware {
  private readonly contextSecret = String(process.env.INTERNAL_CONTEXT_SECRET || '').trim();

  constructor() {
    if (!this.contextSecret) {
      throw new Error('INTERNAL_CONTEXT_SECRET is required');
    }
  }

  use(req: any, _res: any, next: () => void): void {
    const path = req.originalUrl?.split('?')[0] || req.url;
    const method = String(req.method || 'GET').toUpperCase();

    if (path === '/api/health') {
      next();
      return;
    }

    // LLM Proxy 对外端点：外部 agent 用 Agent API Key 鉴权（在 controller 内），不要求内部上下文
    if (path === '/api/v1/chat/completions') {
      next();
      return;
    }

    // MCP 对外端点（REQ-0174）：bot key / project key 鉴权（在 controller 内），不要求内部上下文；
    // 解码网关转发的 project key 上下文供 controller 读取。
    if (path === '/api/v1/mcp') {
      this.decodeGatewayContexts(req);
      this.tryDecodeUserContext(req);
      next();
      return;
    }

    // 外部 Connector 端点（Rock 客户端）：用 client key 鉴权，不要求内部上下文
    if (path.startsWith('/api/v1/connectors')) {
      next();
      return;
    }

    // Rock 中转 LLM 端点（D-034）：connector key 鉴权（controller 内），不要求内部上下文
    if (path.startsWith('/api/v1/bots/')) {
      next();
      return;
    }

    // 工具执行端点：bot key / project key 鉴权，豁免 HMAC（REQ-0168）。
    const authHeader = req.headers.authorization as string | undefined;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const isToolExecutePath = method === 'POST' && /^\/api\/tools\/[^/]+\/execute$/.test(path);

    if (isToolExecutePath) {
      this.decodeGatewayContexts(req);
      if (bearerToken.startsWith('sk-agent-') || req.projectApiKeyContext || req.agentApiKeyContext) {
        // 可选解码内部上下文（内部 runtime 经网关时已签名），失败不阻塞，guard 会按 bot/project key 鉴权。
        this.tryDecodeUserContext(req);
        next();
        return;
      }
    }

    const encodedContext = req.headers['x-user-context'] as string | undefined;
    const signature = req.headers['x-user-signature'] as string | undefined;

    if (!encodedContext || !signature) {
      throw new UnauthorizedException('Missing internal user context');
    }

    const valid = verifyEncodedContext(encodedContext, signature, this.contextSecret);
    if (!valid) {
      throw new UnauthorizedException('Invalid internal user context signature');
    }

    req.userContext = decodeUserContext(encodedContext);
    this.decodeGatewayContexts(req);

    next();
  }

  private tryDecodeUserContext(req: any): void {
    const encodedContext = req.headers['x-user-context'] as string | undefined;
    const signature = req.headers['x-user-signature'] as string | undefined;
    if (!encodedContext || !signature) return;
    if (!verifyEncodedContext(encodedContext, signature, this.contextSecret)) return;
    req.userContext = decodeUserContext(encodedContext);
  }

  /** 解码网关转发的 project key / agent key 上下文。 */
  private decodeGatewayContexts(req: any): void {
    const projectApiKeyHeader = req.headers['x-project-api-key-context'] as string | undefined;
    if (projectApiKeyHeader) {
      try {
        const decoded = Buffer.from(projectApiKeyHeader, 'base64url').toString('utf8');
        req.projectApiKeyContext = JSON.parse(decoded);
      } catch {
        // 解析失败不阻塞请求，降级处理
      }
    }

    const agentApiKeyHeader = req.headers['x-agent-api-key-context'] as string | undefined;
    if (agentApiKeyHeader) {
      try {
        const decoded = Buffer.from(agentApiKeyHeader, 'base64url').toString('utf8');
        req.agentApiKeyContext = JSON.parse(decoded);
      } catch {
        // 解析失败不阻塞请求，降级处理
      }
    }
  }
}
