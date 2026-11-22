import { OpenCodeExecutionService } from './opencode-execution.service';

describe('OpenCodeExecutionService', () => {
  describe('mapOpenCodeEventToRuntimeEvent', () => {
    let service: OpenCodeExecutionService;

    beforeEach(() => {
      service = new OpenCodeExecutionService({} as any, {} as any, {} as any);
    });

    it.each([
      ['run.complete', 'run.completed'],
      ['run.completed', 'run.completed'],
      ['run:complete', 'run.completed'],
      ['run:completed', 'run.completed'],
    ])('maps "%s" to runtimeEventType "%s"', (type, expected) => {
      const result = service.mapOpenCodeEventToRuntimeEvent({
        type,
        payload: { text: 'done' },
      } as any);
      expect(result.runtimeEventType).toBe(expected);
    });

    it.each([
      'step.complete',
      'step.completed',
      'tool.completed',
      'initialization.completed',
      'session.completed',
      'task.done',
      'step.done',
      'run_success', // not in allow-list
    ])('does NOT map intermediate event "%s" to run.completed', (type) => {
      const result = service.mapOpenCodeEventToRuntimeEvent({
        type,
        payload: {},
      } as any);
      expect(result.runtimeEventType).not.toBe('run.completed');
      expect(result.runtimeEventType).toBe('ignore');
    });

    it.each([
      ['run.failed', 'run.failed'],
      ['run:failed', 'run.failed'],
      ['run.error', 'run.failed'],
      ['run:error', 'run.failed'],
    ])('maps "%s" to runtimeEventType "%s"', (type, expected) => {
      const result = service.mapOpenCodeEventToRuntimeEvent({
        type,
        payload: { error: 'oops' },
      } as any);
      expect(result.runtimeEventType).toBe(expected);
    });

    it.each([
      'step.failed',
      'tool.error',
      'tool_call.error',
      'llm.error',
      'step.error',
    ])('does NOT map intermediate error "%s" to run.failed', (type) => {
      const result = service.mapOpenCodeEventToRuntimeEvent({
        type,
        payload: {},
      } as any);
      expect(result.runtimeEventType).not.toBe('run.failed');
      expect(result.runtimeEventType).toBe('ignore');
    });

    it('normalizes case: "Run.Complete" → run.completed', () => {
      const result = service.mapOpenCodeEventToRuntimeEvent({
        type: 'Run.Complete',
        payload: {},
      } as any);
      expect(result.runtimeEventType).toBe('run.completed');
    });

    it('maps progress/delta events to llm.delta', () => {
      const result = service.mapOpenCodeEventToRuntimeEvent({
        type: 'step.progress',
        payload: { delta: 'hello' },
      } as any);
      expect(result.runtimeEventType).toBe('llm.delta');
    });
  });

  it('extracts delta from parts payload', () => {
    const service = new OpenCodeExecutionService({} as any, {} as any, {} as any);
    const text = service['extractDeltaText']({
      parts: [{ type: 'text', text: 'hello ' }, { type: 'text', text: 'world' }],
    });
    expect(text).toBe('hello world');
  });

  it('extracts delta from info.content payload', () => {
    const service = new OpenCodeExecutionService({} as any, {} as any, {} as any);
    const text = service['extractDeltaText']({
      info: { content: 'from info content' },
    });
    expect(text).toBe('from info content');
  });

  it('reconstructs response from events when prompt response empty', async () => {
    const adapter = {
      createSession: jest.fn().mockResolvedValue({ id: 'session-1' }),
      promptSession: jest.fn().mockResolvedValue({ response: '', metadata: {} }),
      subscribeEvents: jest.fn().mockImplementation(async function* () {
        yield {
          type: 'step.progress',
          sessionId: 'session-1',
          timestamp: new Date().toISOString(),
          payload: { delta: 'hello ' },
          raw: {},
        };
        yield {
          type: 'step.progress',
          sessionId: 'session-1',
          timestamp: new Date().toISOString(),
          payload: { parts: [{ type: 'text', text: 'world' }] },
          raw: {},
        };
      }),
    } as any;

    const runtimeOrchestrator = {
      recordLlmDelta: jest.fn().mockResolvedValue(undefined),
    } as any;

    const runtimePersistence = {
      bulkCreateMessageWithParts: jest.fn().mockResolvedValue(undefined),
    } as any;

    const service = new OpenCodeExecutionService(adapter, runtimeOrchestrator, runtimePersistence);
    const result = await service.executeWithRuntimeBridge({
      runtimeContext: {
        runId: 'run-1',
        userMessageId: 'msg-1',
        traceId: 'trace-1',
        sessionId: 'runtime-session-1',
      } as any,
      agentId: 'agent-1',
      taskId: 'task-1',
      taskPrompt: 'test',
      title: 't',
      sessionConfig: {},
      model: {
        providerID: 'openai',
        modelID: 'gpt-4o-mini',
      },
      runtime: undefined,
    });

    expect(result.response).toBe('hello world');
    expect(runtimeOrchestrator.recordLlmDelta).toHaveBeenCalled();
  });
});
