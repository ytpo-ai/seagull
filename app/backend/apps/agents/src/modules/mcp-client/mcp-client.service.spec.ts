import { McpClientService } from './mcp-client.service';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

function makeService(serverModelMock: any = {}, toolModelMock: any = {}) {
  return new McpClientService(serverModelMock as any, toolModelMock as any);
}

describe('McpClientService', () => {
  beforeEach(() => {
    process.env.ENCRYPTION_KEY = 'test-encryption-key';
  });

  it('validateInput: 缺 name 抛错', () => {
    const service = makeService();
    expect(() => (service as any).validateInput({ transport: 'sse', url: 'http://x' })).toThrow('name is required');
  });

  it('validateInput: 非法 transport 抛错', () => {
    const service = makeService();
    expect(() => (service as any).validateInput({ name: 'n', transport: 'grpc', url: 'http://x' })).toThrow(
      'invalid transport',
    );
  });

  it('validateInput: streamable-http 缺 url 抛错', () => {
    const service = makeService();
    expect(() => (service as any).validateInput({ name: 'n', transport: 'streamable-http' })).toThrow(
      'url is required',
    );
  });

  it('validateInput: stdio 缺 command 抛错', () => {
    const service = makeService();
    expect(() => (service as any).validateInput({ name: 'n', transport: 'stdio' })).toThrow('command is required');
  });

  it('normalizeSegment 归一化到安全字符集（点/空格/符号转连字符）', () => {
    const service = makeService();
    expect((service as any).normalizeSegment('Slack.Send_Message!')).toBe('slack-send_message');
    expect((service as any).normalizeSegment('  My Tool  ')).toBe('my-tool');
  });

  it('buildServerSegment 非 ascii 名称回退 id 短哈希', () => {
    const service = makeService();
    expect((service as any).buildServerSegment({ name: '企业微信', id: 'abc123xyz' })).toMatch(/^server-/);
  });

  it('encryptHeaders / decryptHeaders 往返一致且不回显明文', () => {
    const service = makeService();
    const headers = { Authorization: 'Bearer token-123', 'X-Custom': 'v' };
    const ciphertext = (service as any).encryptHeaders(headers);
    expect(ciphertext).toBeTruthy();
    expect(ciphertext).not.toContain('token-123');
    expect((service as any).decryptHeaders({ headersCiphertext: ciphertext })).toEqual(headers);
  });

  it('createServer 加密 header 并返回脱敏视图（hasAuth，不含密文）', async () => {
    const created: any = {};
    const serverModel = {
      create: jest.fn().mockImplementation((doc: any) => {
        Object.assign(created, doc);
        return Promise.resolve(created);
      }),
    };
    const service = makeService(serverModel, {});

    const view = await service.createServer({
      name: 'Slack',
      transport: 'streamable-http',
      url: 'http://localhost:8080/mcp',
      headers: { Authorization: 'Bearer abc' },
    });

    expect(created.headersCiphertext).toBeTruthy();
    expect(created.headersCiphertext).not.toContain('Bearer abc');
    expect(view.hasAuth).toBe(true);
    expect((view as any).headersCiphertext).toBeUndefined();
    expect(view.transport).toBe('streamable-http');
  });

  it('buildTransport: streamable-http 注入解密后的 header', () => {
    const service = makeService();
    const ciphertext = (service as any).encryptHeaders({ Authorization: 'Bearer abc' });

    const transport = (service as any).buildTransport({
      transport: 'streamable-http',
      url: 'http://localhost:8080/mcp',
      headersCiphertext: ciphertext,
    });

    expect(transport).toBeInstanceOf(StreamableHTTPClientTransport);
    expect(String((transport as any)._url)).toContain('localhost:8080/mcp');
    expect((transport as any)._requestInit?.headers?.Authorization).toBe('Bearer abc');
  });

  it('buildTransport: sse 构造 SSEClientTransport', () => {
    const service = makeService();
    const transport = (service as any).buildTransport({
      transport: 'sse',
      url: 'http://localhost:8080/sse',
    });
    expect(transport).toBeInstanceOf(SSEClientTransport);
  });

  it('buildTransport: stdio 构造 StdioClientTransport（合并 process.env）', () => {
    const service = makeService();
    const transport = (service as any).buildTransport({
      transport: 'stdio',
      command: 'node',
      args: ['server.js'],
      env: { FOO: 'bar' },
    });
    expect(transport).toBeInstanceOf(StdioClientTransport);
  });
});
