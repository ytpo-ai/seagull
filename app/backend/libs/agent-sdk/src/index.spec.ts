import { SeagullClient } from './index';

describe('SeagullClient (薄 SDK)', () => {
  const baseUrl = 'http://localhost:3100';
  const apiKey = 'sk-agent-abc';
  const client = new SeagullClient({ baseUrl, agentApiKey: apiKey });

  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sessions.create 以 Bearer key POST /v1/connectors/sessions', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ sessionId: 's1', agentId: 'a', connectorType: 'opencode', scenario: 'chat', contextLayers: [] }),
    });
    const session = await client.sessions.create({ connectorType: 'opencode', agentId: 'a', scenario: 'chat' });
    expect(session.sessionId).toBe('s1');
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/v1/connectors/sessions`,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ authorization: `Bearer ${apiKey}` }),
      }),
    );
  });

  it('sessions.emit 上报单条事件', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ accepted: 1, duplicates: 0, rejected: 0, eventIds: ['e-1'] }) });
    const result = await client.sessions.emit('s1', { eventId: 'e-1', type: 'tool.call', payload: { toolId: 'x' } });
    expect(result.accepted).toBe(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `${baseUrl}/v1/connectors/sessions/s1/events`,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('HTTP 非 2xx 抛错并带服务端 message', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: { message: 'Session does not belong to agent' } }),
    });
    await expect(client.sessions.getContext('s1')).rejects.toThrow('Session does not belong to agent');
  });
});
