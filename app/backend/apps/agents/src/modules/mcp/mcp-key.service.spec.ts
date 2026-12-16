import { ForbiddenException } from '@nestjs/common';
import { McpKeyService } from './mcp-key.service';

describe('McpKeyService', () => {
  it('员工不拥有该 bot 时抛 ForbiddenException', async () => {
    const seatClaim = {
      listEmployeeBotIds: jest.fn().mockResolvedValue(['bot-a']),
      resolveAgentIdByIdentifier: jest.fn().mockResolvedValue('bot-b'),
    };
    const service = new McpKeyService({} as any, seatClaim as any);

    await expect(service.issueKey('emp-1', 'bot-b')).rejects.toThrow(ForbiddenException);
  });

  it('拥有 bot 时返回取/签出的 bot key', async () => {
    const seatClaim = {
      listEmployeeBotIds: jest.fn().mockResolvedValue(['bot-a', 'bot-b']),
      resolveAgentIdByIdentifier: jest.fn().mockResolvedValue('bot-b'),
    };
    const agentApiKey = {
      getRuntimeKeyPlaintext: jest.fn().mockResolvedValue({ keyId: 'key-1', plaintext: 'sk-agent-plain' }),
    };
    const service = new McpKeyService(agentApiKey as any, seatClaim as any);

    const result = await service.issueKey('emp-1', 'bot-b');

    expect(agentApiKey.getRuntimeKeyPlaintext).toHaveBeenCalledWith('bot-b', 'mcp-deploy');
    expect(result).toEqual({ agentBotId: 'bot-b', keyId: 'key-1', apiKey: 'sk-agent-plain' });
  });

  it('工号 no 解析到规范 id 后签发 key（REQ-0211/0214）', async () => {
    const seatClaim = {
      listEmployeeBotIds: jest.fn().mockResolvedValue(['bot-a']),
      resolveAgentIdByIdentifier: jest.fn().mockResolvedValue('bot-a'),
    };
    const agentApiKey = {
      getRuntimeKeyPlaintext: jest.fn().mockResolvedValue({ keyId: 'key-1', plaintext: 'sk-agent-plain' }),
    };
    const service = new McpKeyService(agentApiKey as any, seatClaim as any);

    const result = await service.issueKey('emp-1', 'B0005');

    expect(seatClaim.resolveAgentIdByIdentifier).toHaveBeenCalledWith('B0005');
    expect(agentApiKey.getRuntimeKeyPlaintext).toHaveBeenCalledWith('bot-a', 'mcp-deploy');
    expect(result.agentBotId).toBe('bot-a');
  });
});
