import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { LlmProxyService } from './llm-proxy.service';

describe('LlmProxyService', () => {
  const agent = {
    name: '架构师',
    roleId: 'role-architect',
    isActive: true,
    id: 'agent-1',
    _id: 'agent-1',
    model: { id: 'model-1', provider: 'deepseek', model: 'deepseek-v4', providerId: 'prov-1' },
    config: {},
    skills: [],
  };
  const provider = { _id: 'prov-1', name: 'deepseek', status: 'active', apiKeyCiphertext: 'enc' };
  const modelDoc = { id: 'model-1', provider: 'deepseek', model: 'deepseek-v4', status: 'active' };

  function buildService(overrides: Record<string, any> = {}) {
    const deps = {
      agentApiKeyService: {
        resolveAgentByKey: async () => ({ agentId: 'agent-1', keyId: 'key-1' }),
      },
      seatClaimService: {
        listEmployeeBotIds: async () => ['agent-1'],
      },
      memoryRouter: { recall: async () => ({ hits: [], degraded: true }) },
      proxyService: {
        chat: async () => ({ content: 'hello', usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 }, finishReason: 'stop', model: 'deepseek-v4' }),
        streamChat: async () => undefined,
      },
      modelPricingService: { getPricing: async () => undefined, calculateCost: () => 0 },
      agentModel: { findOne: () => ({ exec: async () => agent }) },
      agentRoleModel: { findOne: () => ({ lean: () => ({ exec: async () => ({ code: 'technical-architect' }) }) }) },
      providerModel: { findById: () => ({ exec: async () => provider }), findOne: () => ({ exec: async () => provider }) },
      modelRegistryModel: { findOne: () => ({ exec: async () => modelDoc }) },
      agentMessageModel: { create: async (doc: any) => doc, aggregate: async () => [] },
      agentSessionModel: {
        findOneAndUpdate: () => ({ exec: async () => ({ id: 'session-1' }) }),
        updateOne: () => ({ exec: async () => undefined }),
      },
      skillModel: { find: () => ({ select: () => ({ lean: () => ({ exec: async () => [] }) }) }) },
      messageBus: { publish: async () => undefined },
      llmLogService: { record: async () => undefined },
      ...overrides,
    };
    return new LlmProxyService(
      deps.agentApiKeyService as any,
      deps.seatClaimService as any,
      deps.memoryRouter as any,
      deps.proxyService as any,
      deps.modelPricingService as any,
      deps.agentModel as any,
      deps.agentRoleModel as any,
      deps.providerModel as any,
      deps.modelRegistryModel as any,
      deps.agentMessageModel as any,
      deps.agentSessionModel as any,
      deps.skillModel as any,
      deps.messageBus as any,
      deps.llmLogService as any,
    );
  }

  it('无效 key 抛 401', async () => {
    const service = buildService({ agentApiKeyService: { resolveAgentByKey: async () => null } });
    await expect(service.complete('sk-agent-bad', { messages: [{ role: 'user', content: 'hi' }] })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('非流式返回 OpenAI-compatible 响应', async () => {
    const service = buildService();
    const res = await service.complete('sk-agent-good', { messages: [{ role: 'user', content: 'hi' }] });
    expect(res.object).toBe('chat.completion');
    expect(res.choices[0].message.content).toBe('hello');
    expect(res.usage).toEqual({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 });
  });

  it('记忆注入：degraded 时仅注入身份内核前缀', async () => {
    let capturedMessages: any;
    const service = buildService({
      proxyService: {
        chat: async (_m: any, _p: any, messages: any) => {
          capturedMessages = messages;
          return { content: 'ok', usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 }, finishReason: 'stop', model: 'deepseek-v4' };
        },
      },
    });
    await service.complete('sk-agent-good', { messages: [{ role: 'user', content: 'hi' }] });
    const system = capturedMessages.find((m: any) => m.role === 'system');
    expect(system.content).toContain('[记忆·身份内核 v1]');
    expect(system.content).toContain('架构师');
    // degraded → 不含相关经验块
    expect(system.content).not.toContain('[记忆·相关经验]');
  });

  it('模型路由：显式 model + allowOverride 默认放行', async () => {
    let lookupQuery: any;
    const service = buildService({
      modelRegistryModel: {
        findOne: (q: any) => {
          lookupQuery = q;
          return { exec: async () => ({ ...modelDoc, id: 'requested-model', model: 'requested-model' }) };
        },
      },
    });
    await service.complete('sk-agent-good', { model: 'requested-model', messages: [{ role: 'user', content: 'hi' }] });
    expect(lookupQuery).toEqual({ id: 'requested-model' });
  });

  it('模型路由：中继占位模型 seagull-relay 回落到 bot 绑定模型', async () => {
    let lookupQuery: any;
    const service = buildService({
      modelRegistryModel: {
        findOne: (q: any) => {
          lookupQuery = q;
          return { exec: async () => ({ ...modelDoc, id: 'model-1', model: 'deepseek-v4' }) };
        },
      },
    });
    const res = await service.completeForBot('employee-a', 'agent-1', {
      model: 'seagull-relay',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(lookupQuery).toEqual({ id: 'model-1' });
    expect(res.choices[0].message.content).toBe('hello');
  });

  it('模型路由：id 优先匹配，避免误命中第三方渠道 model 字段带 provider/ 前缀的模型', async () => {
    const queries: any[] = [];
    let routedModel: any;
    // 复现：官方渠道模型 id=`deepseek/deepseek-flash`，但第三方渠道（tencent-tokenhub）存在
    // model=`deepseek/deepseek-flash` 的同名字段。旧 `$or` 查询会误命中第三方条目，
    // 导致把 `deepseek/deepseek-flash` 透传给官方上游（400）。
    const service = buildService({
      agentModel: {
        findOne: () => ({
          exec: async () => ({
            ...agent,
            model: { id: 'deepseek/deepseek-flash', provider: 'deepseek', model: 'deepseek-flash', providerId: 'prov-1' },
          }),
        }),
      },
      modelRegistryModel: {
        findOne: (q: any) => {
          queries.push(q);
          if (q.id === 'deepseek/deepseek-flash') {
            return { exec: async () => ({ id: 'deepseek/deepseek-flash', provider: 'deepseek', model: 'deepseek-flash', status: 'active' }) };
          }
          // 若走到裸 model 名兜底，返回第三方带前缀条目（复现旧 bug）。
          return { exec: async () => ({ id: 'tencent-tokenhub/deepseek-deepseek-flash', provider: 'tencent-tokenhub', model: 'deepseek/deepseek-flash', status: 'active' }) };
        },
      },
      proxyService: {
        chat: async (m: any) => {
          routedModel = m;
          return { content: 'ok', usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 }, finishReason: 'stop', model: m.model };
        },
      },
    });

    await service.completeForBot('employee-a', 'agent-1', { model: 'seagull-relay', messages: [{ role: 'user', content: 'hi' }] });

    expect(queries[0]).toEqual({ id: 'deepseek/deepseek-flash' });
    expect(routedModel.model).toBe('deepseek-flash');
    expect(routedModel.provider).toBe('deepseek');
  });

  it('流式回传 tool_calls delta 与 tool_calls finish_reason', async () => {
    const chunks: any[] = [];
    const service = buildService({
      proxyService: {
        streamChat: async (_m: any, _p: any, _messages: any, options: any) => {
          options.onToolCall?.({ index: 0, id: 'call-1', type: 'function', function: { name: 'subagent_codex', arguments: '{"prompt":"x"}' } });
          return {
            content: '',
            toolCalls: [{ id: 'call-1', name: 'subagent_codex', arguments: '{"prompt":"x"}' }],
            usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
            finishReason: 'tool_calls',
            model: 'deepseek-v4',
          };
        },
      },
    });
    await service.streamForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'hi' }] }, (chunk) => chunks.push(chunk));
    const toolChunk = chunks.find((c) => c.choices?.[0]?.delta?.tool_calls);
    expect(toolChunk).toBeTruthy();
    expect(toolChunk.choices[0].delta.tool_calls[0].function.name).toBe('subagent_codex');
    expect(chunks[chunks.length - 1].choices[0].finish_reason).toBe('tool_calls');
  });

  it('chat 流式的收尾帧下发 usage，缓存命中走 prompt_tokens_details', async () => {
    const chunks: any[] = [];
    const service = buildService({
      proxyService: {
        streamChat: async (_m: any, _p: any, _messages: any, options: any) => {
          options.onToken('ok');
          return {
            content: 'ok',
            usage: { promptTokens: 1012, completionTokens: 5, totalTokens: 1017, cachedTokens: 896 },
            finishReason: 'stop',
            model: 'deepseek-v4',
          };
        },
      },
    });
    await service.streamForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'hi' }] }, (chunk) => chunks.push(chunk));

    const terminal = chunks[chunks.length - 1];
    expect(terminal.choices[0].finish_reason).toBe('stop');
    expect(terminal.usage).toEqual({
      prompt_tokens: 1012,
      completion_tokens: 5,
      total_tokens: 1017,
      prompt_tokens_details: { cached_tokens: 896 },
    });
  });

  it('落库 tokens 把缓存命中拆成互斥桶，input 不含缓存', async () => {
    let created: any;
    const service = buildService({
      agentMessageModel: {
        create: async (doc: any) => { created = doc; return doc; },
        aggregate: async () => [],
      },
      proxyService: {
        chat: async () => ({
          content: 'hello',
          usage: { promptTokens: 1012, completionTokens: 5, totalTokens: 1017, cachedTokens: 896, cacheWriteTokens: 12 },
          finishReason: 'stop',
          model: 'deepseek-v4',
        }),
      },
    });
    await service.complete('sk-agent-good', { messages: [{ role: 'user', content: 'hi' }] });

    expect(created.tokens).toEqual({ input: 104, output: 5, total: 1017, cacheRead: 896, cacheWrite: 12 });
  });

  it('Anthropic 流式 usage 把缓存命中单列，input_tokens 扣掉缓存', async () => {
    const chunks: any[] = [];
    const service = buildService({
      proxyService: {
        streamChat: async (_m: any, _p: any, _messages: any, options: any) => {
          options.onToken('ok');
          return {
            content: 'ok',
            usage: { promptTokens: 1012, completionTokens: 5, totalTokens: 1017, cachedTokens: 896, cacheWriteTokens: 12 },
            finishReason: 'stop',
            model: 'deepseek-v4',
          };
        },
      },
    });
    await service.streamForBotAnthropic('employee-a', 'agent-1', { max_tokens: 64, messages: [{ role: 'user', content: 'hi' }] }, (chunk) => chunks.push(chunk));

    const delta = chunks.find((c) => c.type === 'message_delta');
    expect(delta.usage).toEqual({
      input_tokens: 104,
      output_tokens: 5,
      cache_read_input_tokens: 896,
      cache_creation_input_tokens: 12,
    });
  });

  it('经 Rock 中转（relayed）时把溯源写入 usage 元数据', async () => {
    let created: any;
    const service = buildService({
      agentMessageModel: {
        create: async (doc: any) => { created = doc; return doc; },
        aggregate: async () => [],
      },
    });
    await service.complete('sk-agent-good', { messages: [{ role: 'user', content: 'hi' }] }, {
      agentBotId: 'agent-bot-C',
      employeeId: 'employee-a',
      connectorClientId: 'rock-a',
      relayed: true,
    });
    expect(created.metadata.provenance).toEqual({
      agentBotId: 'agent-bot-C',
      employeeId: 'employee-a',
      connectorClientId: 'rock-a',
      relayed: true,
    });
  });

  it('bot 中转：员工拥有该 bot 时走同一流水线', async () => {
    const service = buildService();
    const res = await service.completeForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'hi' }] });
    expect(res.choices[0].message.content).toBe('hello');
  });

  it('bot 中转：员工不拥有该 bot 时抛 403', async () => {
    const service = buildService({ seatClaimService: { listEmployeeBotIds: async () => [] } });
    await expect(
      service.completeForBot('employee-a', 'agent-1', { messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('默认激活 skill 注入全文，绑定池只注入目录摘要', async () => {
    let capturedMessages: any;
    const assistant = {
      ...agent,
      roleId: 'role-assistant',
      skills: ['skill-1', 'skill-2'],
      defaultActiveSkillIds: ['skill-1'],
    };
    const service = buildService({
      agentModel: { findOne: () => ({ exec: async () => assistant }) },
      skillModel: {
        find: () => ({
          select: () => ({
            lean: () => ({
              exec: async () => [
                { id: 'skill-1', name: '工作指导', slug: 'rock-assistant-work-guidance', description: '默认激活指导', tags: ['rock'], content: '指导正文' },
                { id: 'skill-2', name: '检测编排', slug: 'rock-tool-detect', description: '推荐命令与顺序', tags: ['rock', 'detect'], content: '检测正文' },
              ],
            }),
          }),
        }),
      },
      proxyService: {
        chat: async (_m: any, _p: any, messages: any) => {
          capturedMessages = messages;
          return { content: 'ok', usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 }, finishReason: 'stop', model: 'deepseek-v4' };
        },
      },
    });
    await service.complete('sk-agent-good', { messages: [{ role: 'user', content: 'hi' }] });
    const system = capturedMessages.find((m: any) => m.role === 'system');
    // 默认激活：全文注入
    expect(system.content).toContain('[技能·默认激活]');
    expect(system.content).toContain('指导正文');
    // 目录：只含摘要，不含未激活 skill 的正文
    expect(system.content).toContain('[技能·目录]');
    expect(system.content).toContain('rock-tool-detect');
    expect(system.content).not.toContain('检测正文');
    // 不再有旧的硬编码 slug 注入块
    expect(system.content).not.toContain('[技能·指引]');
  });

  it('getSkillForBot：绑定池内 skill 返回全文，池外/未拥有 bot 拒绝', async () => {
    const assistant = { ...agent, skills: ['skill-1'] };
    const service = buildService({
      seatClaimService: { listEmployeeBotIds: async () => ['agent-1'] },
      agentModel: { findOne: () => ({ exec: async () => assistant }) },
      skillModel: {
        findOne: (q: any) => ({
          lean: () => ({
            exec: async () => (q.slug === 'rock-tool-detect'
              ? { id: 'skill-1', name: '检测编排', slug: 'rock-tool-detect', content: '检测正文' }
              : null),
          }),
        }),
      },
    });
    const skill = await service.getSkillForBot('employee-a', 'agent-1', 'rock-tool-detect');
    expect(skill.content).toBe('检测正文');
    await expect(service.getSkillForBot('employee-a', 'agent-1', 'unbound-slug')).rejects.toThrow(ForbiddenException);
  });

  it('getSkillForBot：员工不拥有该 bot 时抛 403', async () => {
    const service = buildService({ seatClaimService: { listEmployeeBotIds: async () => [] } });
    await expect(service.getSkillForBot('employee-a', 'agent-1', 'rock-tool-detect')).rejects.toThrow(ForbiddenException);
  });

  it('Responses 工具翻译：function 透传、namespace 展开、web_search 跳过', async () => {
    let capturedTools: any;
    const service = buildService({
      proxyService: {
        chat: async (_m: any, _p: any, _messages: any, options: any) => {
          capturedTools = options?.tools;
          return { content: 'ok', usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 }, finishReason: 'stop', model: 'deepseek-v4' };
        },
      },
    });
    const res = await service.completeForBotResponses('employee-a', 'agent-1', {
      input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }],
      tools: [
        { type: 'function', name: 'exec_command', parameters: {} },
        { type: 'namespace', name: 'multi_agent_v1', tools: [{ type: 'function', name: 'spawn_agent', parameters: {} }] },
        { type: 'web_search', external_web_access: false },
      ],
    });
    expect(res.object).toBe('response');
    expect(res.output).toEqual([{ type: 'message', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text: 'ok', annotations: [] }] }]);
    expect(capturedTools.map((t: any) => t.function.name)).toEqual(['exec_command', 'spawn_agent']);
  });

  it('Responses 并行 function_call 合并为单条 assistant tool_calls 消息', async () => {
    let capturedMessages: any;
    const service = buildService({
      proxyService: {
        chat: async (_m: any, _p: any, messages: any) => {
          capturedMessages = messages;
          return { content: 'ok', usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 }, finishReason: 'stop', model: 'deepseek-v4' };
        },
      },
    });
    await service.completeForBotResponses('employee-a', 'agent-1', {
      input: [
        { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] },
        { type: 'function_call', call_id: 'call-1', name: 'exec_command', arguments: '{"cmd":"a"}' },
        { type: 'function_call', call_id: 'call-2', name: 'exec_command', arguments: '{"cmd":"b"}' },
        { type: 'function_call_output', call_id: 'call-1', output: 'result-a' },
        { type: 'function_call_output', call_id: 'call-2', output: 'result-b' },
      ],
    });
    const assistant = capturedMessages.find((m: any) => m.role === 'assistant');
    expect(assistant.tool_calls).toHaveLength(2);
    expect(assistant.tool_calls.map((c: any) => c.id)).toEqual(['call-1', 'call-2']);
    expect(assistant.reasoning_content).toBe('');
    expect(capturedMessages.filter((m: any) => m.role === 'tool').map((t: any) => t.tool_call_id)).toEqual(['call-1', 'call-2']);
  });

  it('直连无 sessionId：生成 bot- 前缀会话并同时落 user + assistant 消息', async () => {
    const created: any[] = [];
    let sessionUpsertFilter: any;
    let sessionUpsertDoc: any;
    const service = buildService({
      agentMessageModel: {
        create: async (doc: any) => { created.push(doc); return doc; },
        aggregate: async () => [],
      },
      agentSessionModel: {
        findOneAndUpdate: (filter: any, doc: any) => {
          sessionUpsertFilter = filter;
          sessionUpsertDoc = doc;
          return { exec: async () => ({ id: filter.id }) };
        },
        updateOne: () => ({ exec: async () => undefined }),
      },
    });
    await service.complete('sk-agent-good', { messages: [{ role: 'user', content: '你好' }] });

    const userMsg = created.find((m: any) => m.role === 'user');
    const assistantMsg = created.find((m: any) => m.role === 'assistant');
    expect(userMsg).toBeTruthy();
    expect(assistantMsg).toBeTruthy();
    expect(userMsg.sessionId).toMatch(/^bot-/);
    expect(assistantMsg.sessionId).toBe(userMsg.sessionId);
    expect(sessionUpsertFilter).toEqual({ id: userMsg.sessionId });
    expect(sessionUpsertDoc.$setOnInsert.sessionType).toBe('chat');
    expect(sessionUpsertDoc.$setOnInsert.ownerType).toBe('agent');
    expect(sessionUpsertDoc.$setOnInsert.ownerId).toBe('agent-1');
    expect(sessionUpsertDoc.$setOnInsert.metadata).toEqual({ source: 'llm-proxy' });
  });

  it('带 sessionId：复用同一会话，user + assistant 均回填该 sessionId', async () => {
    const created: any[] = [];
    const service = buildService({
      agentMessageModel: {
        create: async (doc: any) => { created.push(doc); return doc; },
        aggregate: async () => [],
      },
    });
    await service.complete('sk-agent-good', { sessionId: 'bot-test-123', messages: [{ role: 'user', content: 'hi' }] });
    const userMsg = created.find((m: any) => m.role === 'user');
    const assistantMsg = created.find((m: any) => m.role === 'assistant');
    expect(userMsg.sessionId).toBe('bot-test-123');
    expect(assistantMsg.sessionId).toBe('bot-test-123');
  });

  it('中转：provenance.rockSessionId 优先于 body.sessionId 作为归并主键', async () => {
    const created: any[] = [];
    const service = buildService({
      agentMessageModel: {
        create: async (doc: any) => { created.push(doc); return doc; },
        aggregate: async () => [],
      },
    });
    await service.completeForBot('employee-a', 'agent-1', {
      sessionId: 'body-session-id',
      messages: [{ role: 'user', content: 'hi' }],
    }, { relayed: true, rockSessionId: 'rock-session-123', employeeId: 'employee-a' });
    const userMsg = created.find((m: any) => m.role === 'user');
    const assistantMsg = created.find((m: any) => m.role === 'assistant');
    expect(userMsg.sessionId).toBe('rock-session-123');
    expect(assistantMsg.sessionId).toBe('rock-session-123');
  });

  it('Responses 路径：sessionId 透传到落库', async () => {
    const created: any[] = [];
    const service = buildService({
      agentMessageModel: {
        create: async (doc: any) => { created.push(doc); return doc; },
        aggregate: async () => [],
      },
    });
    await service.completeForBotResponses('employee-a', 'agent-1', {
      sessionId: 'bot-resp-1',
      input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }],
    });
    const assistantMsg = created.find((m: any) => m.role === 'assistant');
    expect(assistantMsg.sessionId).toBe('bot-resp-1');
  });
});
