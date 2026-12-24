import { Body, Controller, ForbiddenException, Get, Param, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { McpService, rpcError } from './mcp.service';
import type { McpAuthContext } from './mcp.types';
import { McpRpcError } from './mcp.types';

/**
 * Bot 直连 MCP 端点（PLAN-0308）：`POST/GET /v1/bots/:agentBotId/mcp`。
 * 与 `llm-proxy` 的 `/v1/bots/:agentBotId/messages` 完全对称：connector key 鉴权 +
 * URL 路径定位 bot（无 `x-seagull-relayed`、无 relay 的 `botSessionAuth`）。
 * 供 Rock 原生专属助理会话直连云 MCP 工具使用，不走 rock-llm-relay。
 */
@Controller('v1/bots')
export class McpBotController {
  constructor(private readonly mcpService: McpService) {}

  @Get(':agentBotId/mcp')
  async sse(@Req() req: Request, @Res() res: Response, @Param('agentBotId') agentBotId: string): Promise<void> {
    try {
      const auth = await this.resolveConnectorBotAuth(req, agentBotId);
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

  @Post(':agentBotId/mcp')
  async handle(@Req() req: Request, @Res() res: Response, @Param('agentBotId') agentBotId: string, @Body() body: any): Promise<void> {
    try {
      const auth = await this.resolveConnectorBotAuth(req, agentBotId);

      if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
        res.status(200).json(rpcError(body?.id ?? null, -32600, 'Invalid Request'));
        return;
      }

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

  private async resolveConnectorBotAuth(req: Request, agentBotId: string): Promise<McpAuthContext> {
    const token = this.extractBearerToken(req);
    return this.mcpService.resolveConnectorBotAuth(token, agentBotId, 'connector-bot');
  }

  private extractBearerToken(req: Request): string {
    const authHeader = req.headers.authorization as string | undefined;
    return authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  }
}
