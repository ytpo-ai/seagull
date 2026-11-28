import { Body, Controller, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AgentApiKeyService } from '../agent-api-keys/agent-api-key.service';
import { McpService } from './mcp.service';
import type { McpAuthContext } from './mcp.types';
import { McpRpcError } from './mcp.types';

const AGENT_API_KEY_PREFIX = 'sk-agent-';
const PROJECT_API_KEY_PREFIX = 'sk-proj-';

/**
 * Seagull MCP 端点（REQ-0174）：`POST /api/v1/mcp`，Streamable HTTP / JSON-RPC 2.0。
 * 用 `@Res()` 直接写响应以绕过全局 ResponseInterceptor（返回原始 JSON-RPC）。
 * 鉴权由 controller 解析：bot key（`sk-agent-*`）→ `resolveAgentByKey`；project key（`sk-proj-*`）
 * → 信任网关 `GatewayAuthGuard` 转发并解码到 `req.projectApiKeyContext` 的 `x-project-api-key-context`。
 */
@Controller('v1/mcp')
export class McpController {
  constructor(
    private readonly agentApiKeyService: AgentApiKeyService,
    private readonly mcpService: McpService,
  ) {}

  @Post()
  async handle(@Req() req: Request, @Res() res: Response, @Body() body: any): Promise<void> {
    try {
      const auth = await this.resolveAuth(req);

      if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
        res.status(200).json(this.rpcError(body?.id ?? null, -32600, 'Invalid Request'));
        return;
      }

      // notification（无 id，如 `notifications/initialized`）：不返回响应。
      if (body.id === undefined || body.id === null) {
        res.status(202).end();
        return;
      }

      const result = await this.dispatch(auth, body.method, body.params, body.id);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        res.status(401).json({ error: { code: -32000, message: error.message } });
        return;
      }
      if (error instanceof McpRpcError) {
        res.status(200).json(this.rpcError(body?.id ?? null, error.code, error.message));
        return;
      }
      res
        .status(200)
        .json(this.rpcError(body?.id ?? null, -32603, error instanceof Error ? error.message : 'Internal error'));
    }
  }

  private async dispatch(
    auth: McpAuthContext,
    method: string,
    params: unknown,
    id: string | number,
  ): Promise<Record<string, unknown>> {
    switch (method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: this.mcpService.initialize(params as { protocolVersion?: string } | undefined),
        };
      case 'tools/list':
        return { jsonrpc: '2.0', id, result: await this.mcpService.listTools(auth) };
      case 'tools/call': {
        const p = (params ?? {}) as { name?: unknown; arguments?: unknown };
        return { jsonrpc: '2.0', id, result: await this.mcpService.callTool(auth, p.name, p.arguments) };
      }
      default:
        return this.rpcError(id, -32601, 'Method not found');
    }
  }

  private async resolveAuth(req: Request): Promise<McpAuthContext> {
    const token = this.extractBearerToken(req);

    if (token.startsWith(AGENT_API_KEY_PREFIX)) {
      const resolved = await this.agentApiKeyService.resolveAgentByKey(token);
      if (!resolved) {
        throw new UnauthorizedException('Invalid agent API key');
      }
      const active = await this.mcpService.isActiveAgent(resolved.agentId);
      if (!active) {
        throw new UnauthorizedException('Agent not found or inactive');
      }
      return { mode: 'agent-api-key', agentId: resolved.agentId, keyId: resolved.keyId };
    }

    if (token.startsWith(PROJECT_API_KEY_PREFIX)) {
      const context = (req as any).projectApiKeyContext as
        | { projectId?: string; allowedAgentIds?: string[]; keyId?: string }
        | undefined;
      if (!context?.projectId) {
        throw new UnauthorizedException('Missing project key context');
      }
      return {
        mode: 'project-api-key',
        projectId: context.projectId,
        allowedAgentIds: context.allowedAgentIds || [],
        keyId: context.keyId || '',
      };
    }

    throw new UnauthorizedException('Missing authorization context');
  }

  private extractBearerToken(req: Request): string {
    const authHeader = req.headers.authorization as string | undefined;
    return authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  }

  private rpcError(id: string | number | null, code: number, message: string): Record<string, unknown> {
    return { jsonrpc: '2.0', id, error: { code, message } };
  }
}
