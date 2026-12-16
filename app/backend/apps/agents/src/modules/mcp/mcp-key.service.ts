import { ForbiddenException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { AgentApiKeyService } from '../agent-api-keys/agent-api-key.service';
import { SeatClaimService } from '../connectors/seat-claim/seat-claim.service';

/**
 * bot key 供应（REQ-0175）：connector 鉴权后，为员工拥有的 bot 签发/取回 bot key 明文。
 * 复用 `getRuntimeKeyPlaintext`（有则取最近 active 有密文 key，无则签发，name 记为 `mcp-deploy`）。
 */
@Injectable()
export class McpKeyService {
  constructor(
    private readonly agentApiKeyService: AgentApiKeyService,
    private readonly seatClaimService: SeatClaimService,
  ) {}

  /**
   * 为员工拥有的 bot 取/签 bot key。
   * @param employeeId - connector key 解析出的员工。
   * @param agentBotId - 目标 bot（agent）id。
   * @returns bot key 明文（仅本次返回）。
   */
  async issueKey(
    employeeId: string,
    agentBotId: string,
  ): Promise<{ agentBotId: string; keyId: string; apiKey: string }> {
    const canonicalId = await this.seatClaimService.resolveAgentIdByIdentifier(agentBotId);
    const ownedBotIds = await this.seatClaimService.listEmployeeBotIds(employeeId);
    if (!canonicalId || !ownedBotIds.includes(canonicalId)) {
      throw new ForbiddenException(`Employee '${employeeId}' does not own bot '${agentBotId}'`);
    }

    const key = await this.agentApiKeyService.getRuntimeKeyPlaintext(canonicalId, 'mcp-deploy');
    if (!key) {
      throw new InternalServerErrorException(`Failed to resolve agent API key for '${agentBotId}'`);
    }
    return { agentBotId: canonicalId, keyId: key.keyId, apiKey: key.plaintext };
  }
}
