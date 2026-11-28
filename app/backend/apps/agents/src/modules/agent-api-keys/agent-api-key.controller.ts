import { Body, Controller, Delete, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { AgentApiKeyService } from './agent-api-key.service';
import { CreateAgentApiKeyDto } from './dto/create-agent-api-key.dto';

@Controller('agents/:agentId/api-keys')
export class AgentApiKeyController {
  constructor(private readonly agentApiKeyService: AgentApiKeyService) {}

  /**
   * POST /api/agents/:agentId/api-keys — 生成新的 Agent API Key（明文仅返回一次）
   */
  @Post()
  generate(@Param('agentId') agentId: string, @Body() dto: CreateAgentApiKeyDto) {
    return this.agentApiKeyService.generate(agentId, { name: dto.name, expiresAt: dto.expiresAt });
  }

  /**
   * GET /api/agents/:agentId/api-keys — 列出 Agent API Key（脱敏）
   */
  @Get()
  list(@Param('agentId') agentId: string) {
    return this.agentApiKeyService.list(agentId);
  }

  /**
   * POST /api/agents/:agentId/api-keys/copy — 返回该 Bot 最新 active key 明文（无则自动生成），供管理后台复制
   */
  @Post('copy')
  async copyKey(@Param('agentId') agentId: string) {
    const result = await this.agentApiKeyService.getOrCreatePrimaryKeyPlaintext(agentId);
    if (!result) {
      throw new NotFoundException(`Agent API Key not available: ${agentId}`);
    }
    return result;
  }

  /**
   * POST /api/agents/:agentId/api-keys/:keyId/rotate — 轮换（旧 key 失效 + 生成新 key）
   */
  @Post(':keyId/rotate')
  rotate(
    @Param('agentId') agentId: string,
    @Param('keyId') keyId: string,
    @Body() dto: CreateAgentApiKeyDto,
  ) {
    return this.agentApiKeyService.rotate(agentId, keyId, { name: dto.name, expiresAt: dto.expiresAt });
  }

  /**
   * DELETE /api/agents/:agentId/api-keys/:keyId — 失效指定 key
   */
  @Delete(':keyId')
  async revoke(@Param('agentId') agentId: string, @Param('keyId') keyId: string) {
    await this.agentApiKeyService.revoke(agentId, keyId);
    return { success: true, message: `Agent API Key ${keyId} 已失效` };
  }
}
