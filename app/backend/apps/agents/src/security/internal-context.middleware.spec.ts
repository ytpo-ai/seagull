import { UnauthorizedException } from '@nestjs/common';
import { InternalContextMiddleware } from './internal-context.middleware';

describe('InternalContextMiddleware（工具执行端点）', () => {
  const originalSecret = process.env.INTERNAL_CONTEXT_SECRET;

  beforeAll(() => {
    process.env.INTERNAL_CONTEXT_SECRET = 'test-internal-context-secret';
  });

  afterAll(() => {
    if (originalSecret === undefined) {
      delete process.env.INTERNAL_CONTEXT_SECRET;
    } else {
      process.env.INTERNAL_CONTEXT_SECRET = originalSecret;
    }
  });

  const createReq = (headers: Record<string, string> = {}): any => ({
    method: 'POST',
    originalUrl: '/api/tools/builtin.x/execute',
    headers,
  });

  it('放行携带 bot key 的工具执行请求', () => {
    const middleware = new InternalContextMiddleware();
    const next = jest.fn();

    middleware.use(createReq({ authorization: 'Bearer sk-agent-abc' }), {}, next);

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('拒绝 project key 工具执行请求', () => {
    const middleware = new InternalContextMiddleware();
    const next = jest.fn();
    const req = createReq({ authorization: 'Bearer sk-proj-abc' });
    req.projectApiKeyContext = { authMode: 'project-api-key', projectId: 'p1' };

    expect(() => middleware.use(req, {}, next)).toThrow(UnauthorizedException);
    expect(next).not.toHaveBeenCalled();
  });

  it('拒绝内部 HMAC 上下文工具执行请求', () => {
    const middleware = new InternalContextMiddleware();
    const next = jest.fn();
    const req = createReq({ 'x-user-context': 'encoded', 'x-user-signature': 'sig' });

    expect(() => middleware.use(req, {}, next)).toThrow(UnauthorizedException);
    expect(next).not.toHaveBeenCalled();
  });
});
