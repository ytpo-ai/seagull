import { ConnectorRegistry } from './connector-registry.service';
import { AgentConnector } from './contracts/agent-connector.interface';

function makeConnector(id: string, transport: 'http' | 'in-process'): AgentConnector {
  return {
    id,
    transport,
    createSession: async () => ({ sessionId: 's', agentId: 'a', connectorType: id, scenario: 'chat', contextLayers: [] }),
    getContext: async () => ({ agentId: 'a', roleCode: 'r', tier: 'executor', identity: '', memory: '', contextLayers: [], model: { providerId: '', modelId: '' }, skills: [] }),
    completeSession: async () => undefined,
  };
}

describe('ConnectorRegistry', () => {
  function buildRegistry(connector?: AgentConnector) {
    return new ConnectorRegistry((connector || makeConnector('internal', 'in-process')) as any);
  }

  it('构造时注册 internal connector，按 id 解析', () => {
    const registry = buildRegistry();
    expect(registry.has('internal')).toBe(true);
    expect(registry.get('internal').id).toBe('internal');
    expect(registry.list()).toHaveLength(1);
  });

  it('重复 id 注册抛错（fail-fast）', () => {
    const registry = buildRegistry();
    expect(() => registry.register(makeConnector('internal', 'in-process'))).toThrow(
      /Duplicate connector id/,
    );
  });

  it('未注册 id 解析抛错', () => {
    const registry = buildRegistry();
    expect(() => registry.get('codex')).toThrow(/Unknown connector/);
  });

  it('可注册额外 connector', () => {
    const registry = buildRegistry();
    registry.register(makeConnector('opencode', 'http'));
    expect(registry.get('opencode').id).toBe('opencode');
    expect(registry.list()).toHaveLength(2);
  });
});
