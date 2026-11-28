import { Controller, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { ConnectorClientService } from '../connectors/connector-client/connector-client.service';
import { McpKeyService } from './mcp-key.service';

/**
 * bot key 供应端点（REQ-0175）：`POST /api/v1/bots/:agentBotId/mcp-key`。
 * connector key（`sk-connector-*`）鉴权 → employeeId，ownership 校验在 {@link McpKeyService}。
 */
@Controller('v1/bots')
export class McpKeyController {
  constructor(
    private readonly connectorClientService: ConnectorClientService,
    private readonly mcpKeyService: McpKeyService,
  ) {}

  @Post(':agentBotId/mcp-key')
  async issueKey(@Req() req: Request, @Param('agentBotId') agentBotId: string) {
    const identity = await this.resolveConnectorIdentity(req);
    if (!identity) {
      throw new UnauthorizedException('Invalid Connector Key');
    }
    return this.mcpKeyService.issueKey(identity.employeeId, agentBotId);
  }

  private async resolveConnectorIdentity(
    req: Request,
  ): Promise<{ employeeId: string; clientId: string } | null> {
    const authHeader = req.headers.authorization as string | undefined;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) return null;
    return this.connectorClientService.resolveClientByKey(token);
  }
}
