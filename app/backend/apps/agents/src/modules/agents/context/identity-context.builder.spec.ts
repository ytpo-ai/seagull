import { IdentityContextBuilder } from './identity-context.builder';

describe('IdentityContextBuilder', () => {
  it('appends agent prompt template content after systemPrompt when promptTemplateRef exists', async () => {
    const contextPromptService = {
      resolvePromptContent: jest.fn().mockResolvedValue('agent-working-guideline'),
    } as any;
    const contextFingerprintService = {
      hashFingerprint: jest.fn().mockImplementation((value: string) => `hash:${value}`),
      resolveSystemContextBlockContent: jest.fn().mockResolvedValue('identity-base-content'),
      buildIdentityMemoDelta: jest.fn(),
    } as any;
    const promptResolverService = {
      resolve: jest.fn().mockResolvedValue({
        content: 'agent-template-content',
        source: 'redis_cache',
      }),
    } as any;

    const builder = new IdentityContextBuilder(
      contextPromptService,
      contextFingerprintService,
      promptResolverService,
    );

    const messages = await builder.build({
      agent: {
        id: 'agent-1',
        systemPrompt: 'base-system-prompt',
        promptTemplateRef: { scene: 'technical', role: 'engineering:frontend-developer' },
      },
      task: { id: 'task-1', title: 't', description: 'd', type: 'chat', priority: 'low' },
      context: {
        task: { id: 'task-1', title: 't', description: 'd', type: 'chat', priority: 'low' },
        previousMessages: [],
        workingMemory: new Map(),
      },
      enabledSkills: [],
      scenarioType: 'chat',
      contextScope: 'session:test',
      identityMemos: [],
      shared: {
        allowedToolIds: [],
        assignedTools: [],
        skillContents: new Map(),
      },
    } as any);

    expect(messages.map((message) => message.content)).toEqual([
      'agent-working-guideline',
      'base-system-prompt',
      'agent-template-content',
    ]);
    expect(promptResolverService.resolve).toHaveBeenCalledWith({
      scene: 'technical',
      role: 'engineering:frontend-developer',
      defaultContent: '',
    });
  });

  it('does not inject agent systemPrompt when trimmed length is less than 5', async () => {
    const contextPromptService = {
      resolvePromptContent: jest.fn().mockResolvedValue('agent-working-guideline'),
    } as any;
    const contextFingerprintService = {
      hashFingerprint: jest.fn().mockImplementation((value: string) => `hash:${value}`),
      resolveSystemContextBlockContent: jest.fn().mockResolvedValue('identity-base-content'),
      buildIdentityMemoDelta: jest.fn(),
    } as any;
    const promptResolverService = {
      resolve: jest.fn(),
    } as any;

    const builder = new IdentityContextBuilder(
      contextPromptService,
      contextFingerprintService,
      promptResolverService,
    );

    const messages = await builder.build({
      agent: {
        id: 'agent-1',
        systemPrompt: ' abc ',
      },
      task: { id: 'task-1', title: 't', description: 'd', type: 'chat', priority: 'low' },
      context: {
        task: { id: 'task-1', title: 't', description: 'd', type: 'chat', priority: 'low' },
        previousMessages: [],
        workingMemory: new Map(),
      },
      enabledSkills: [],
      scenarioType: 'chat',
      contextScope: 'session:test',
      identityMemos: [],
      shared: {
        allowedToolIds: [],
        assignedTools: [],
        skillContents: new Map(),
      },
    } as any);

    expect(messages.map((message) => message.content)).toEqual(['agent-working-guideline']);
  });

  it('injects rendered identity kernel when identityMemos present (G0-①)', async () => {
    const contextPromptService = {
      resolvePromptContent: jest.fn().mockResolvedValue('agent-working-guideline'),
    } as any;
    const contextFingerprintService = {
      hashFingerprint: jest.fn().mockImplementation((value: string) => `hash:${value}`),
      resolveSystemContextBlockContent: jest.fn().mockImplementation(async (options: any) => {
        return options.blockType === 'identity-base' ? 'identity-base-content' : 'identity-kernel-content';
      }),
      buildIdentityMemoDelta: jest.fn(),
    } as any;
    const promptResolverService = { resolve: jest.fn() } as any;

    const builder = new IdentityContextBuilder(
      contextPromptService,
      contextFingerprintService,
      promptResolverService,
    );

    const messages = await builder.build({
      agent: { id: 'agent-1', systemPrompt: 'base-system-prompt' },
      task: { id: 'task-1', title: 't', description: 'd', type: 'chat', priority: 'low' },
      context: {
        task: { id: 'task-1', title: 't', description: 'd', type: 'chat', priority: 'low' },
        previousMessages: [],
        workingMemory: new Map(),
      },
      enabledSkills: [],
      scenarioType: 'chat',
      contextScope: 'session:test',
      identityMemos: [
        {
          id: 'm1',
          title: '身份与职责',
          version: 2,
          content: [
            '## Agent Profile',
            '- **Agent 名称**：张三',
            '- **角色ID**：technical-architect',
            '- **描述**：负责系统架构设计',
            '## 能力域',
            '- **主要领域**：后端',
            '## 工作风格',
            '- 工作伦理：90/100',
          ].join('\n'),
        },
      ],
      shared: { allowedToolIds: [], assignedTools: [], skillContents: new Map() },
    } as any);

    expect(messages.map((message) => message.content)).toContain('identity-kernel-content');
    expect(contextFingerprintService.resolveSystemContextBlockContent).toHaveBeenCalledWith(
      expect.objectContaining({ blockType: 'identity-kernel' }),
    );
  });
});
