import { Body, Controller, ForbiddenException, Get, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AgentApiKeyService } from '../agent-api-keys/agent-api-key.service';
import { McpService, rpcError } from './mcp.service';
import type { McpAuthContext } from './mcp.types';
import { McpRpcError } from './mcp.types';

const AGENT_API_KEY_PREFIX = 'sk-agent-';

/**
 * Seagull MCP 端点（REQ-0174）：`POST /api/v1/mcp`，Streamable HTTP / JSON-RPC 2.0。
 * 用 `@Res()` 直接写响应以绕过全局 ResponseInterceptor（返回原始 JSON-RPC）。
 * 鉴权两条路径：bot key（`sk-agent-*`）→ `resolveAgentByKey`；relay 转发（`x-seagull-relayed: true` +
 * connector key）→ 按 `x-seagull-agent-bot-id` 解析 bot（对齐 llm-proxy bot 路径鉴权）。
 * `GET /api/v1/mcp`（REQ-0253）：streamable-http SSE 通道，鉴权复用 `resolveAuth`，
 * 建立后由 `McpService.registerSseConnection` 接管，广播 `notifications/tools/list_changed`。
 */
@Controller('v1/mcp')
export class McpController {
  constructor(
    private readonly agentApiKeyService: AgentApiKeyService,
    private readonly mcpService: McpService,
  ) {}

  @Get()
  async sse(@Req() req: Request, @Res() res: Response): Promise<void> {
    try {
      const auth = await this.resolveAuth(req);
      this.mcpService.registerSseConnection(auth, res);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        res.status(401).json({ error: { code: -32000, message: error.message } });
        return;
      }
      if (error instanceof ForbiddenException) {
        res.status(403).json({ error: { code: -32000, message: error.message } });
        return;
      }
      res.status(500).json({
        error: { code: -32000, message: error instanceof Error ? error.message : 'Internal error' },
      });
    }
  }

  @Post()
  async handle(@Req() req: Request, @Res() res: Response, @Body() body: any): Promise<void> {
    try {
      const auth = await this.resolveAuth(req);

      if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
        res.status(200).json(rpcError(body?.id ?? null, -32600, 'Invalid Request'));
        return;
      }

      // notification（无 id，如 `notifications/initialized`）：不返回响应。
      if (body.id === undefined || body.id === null) {
        res.status(202).end();
        return;
      }

      const result = await this.mcpService.dispatch(auth, body.method, body.params, body.id);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        res.status(401).json({ error: { code: -32000, message: error.message } });
        return;
      }
      if (error instanceof ForbiddenException) {
        res.status(403).json({ error: { code: -32000, message: error.message } });
        return;
      }
      if (error instanceof McpRpcError) {
        res.status(200).json(rpcError(body?.id ?? null, error.code, error.message));
        return;
      }
      res
        .status(200)
        .json(rpcError(body?.id ?? null, -32603, error instanceof Error ? error.message : 'Internal error'));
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

    // relay 转发（D-034）：connector key 鉴权 + `x-seagull-agent-bot-id` 定位 bot，ownership 校验与 llm-proxy 一致。
    if (String(req.headers['x-seagull-relayed'] ?? '').trim() === 'true') {
      const agentBotId = String(req.headers['x-seagull-agent-bot-id'] ?? '').trim();
      return this.mcpService.resolveConnectorBotAuth(token, agentBotId, 'relayed');
    }

    throw new UnauthorizedException('MCP requires a bot API key (sk-agent-*)');
  }

  private extractBearerToken(req: Request): string {
    const authHeader = req.headers.authorization as string | undefined;
    return authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  }
}
