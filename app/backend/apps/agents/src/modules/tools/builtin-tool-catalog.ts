import {
  TOOL_ID__AGENT_CREATE,
  TOOL_ID__AGENT_LIST,
  TOOL_ID__EMPLYEE_LOGS,
  TOOL_ID__CONTENT_EXTRACT,
  TOOL_ID__GMAIL_SEND_EMAIL,
  TOOL_ID__GET_TOOL_SCHEMA,
  TOOL_ID__MEETING_GET_DETAIL,
  TOOL_ID__MEETING_LIST,
  TOOL_ID__MEETING_SAVE_SUMMARY,
  TOOL_ID__MEETING_SEND_MESSAGE,
  TOOL_ID__MEETING_UPDATE_STATUS,
  TOOL_ID__AGENT_MODEL_ADD,
  TOOL_ID__AGENT_MODEL_LIST,
  TOOL_ID__SEND_INTERNAL_MESSAGE,
  TOOL_ID__AGENT_SKILL_CREATE,
  TOOL_ID__AGENT_SKILL_LIST,
  TOOL_ID__SLACK_SEND_MESSAGE,
  TOOL_ID__WEB_FETCH,
  TOOL_ID__WEB_SEARCH_EXA,
  TOOL_ID__WEB_SEARCH_SERP,
} from './builtin-tool-definitions';

export const BUILTIN_TOOLS = [
      {
        id: TOOL_ID__WEB_SEARCH_EXA,
        name: 'Web Search Exa',
        description: 'Search web information via Exa (auto + highlights compact)',
        type: 'web_search' as const,
        category: 'Information Retrieval',
        requiredPermissions: [{ id: 'basic_web', name: 'Basic Web Access', level: 'basic' }],
        tokenCost: 10,
        implementation: {
          type: 'built_in' as const,
          parameters: { query: 'string', maxResults: 'number' },
        },
      },
      {
        id: TOOL_ID__WEB_SEARCH_SERP,
        name: 'Web Search SERP',
        description: 'Search web information via Composio SERPAPI',
        type: 'web_search' as const,
        category: 'Information Retrieval',
        requiredPermissions: [{ id: 'basic_web', name: 'Basic Web Access', level: 'basic' }],
        tokenCost: 10,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            type: 'object',
            required: ['query'],
            properties: {
              query: { type: 'string', description: '搜索关键词' },
              maxResults: { type: 'number', description: '最大结果数' },
            },
          },
        },
      },
      {
        id: TOOL_ID__WEB_FETCH,
        name: 'Web Fetch',
        description: 'Fetch webpage content by URL and return clean text',
        type: 'web_search' as const,
        category: 'Information Retrieval',
        requiredPermissions: [{ id: 'basic_web', name: 'Basic Web Access', level: 'basic' }],
        tokenCost: 8,
        implementation: {
          type: 'built_in' as const,
          parameters: { url: 'string', maxChars: 'number', timeoutMs: 'number' },
        },
      },
      {
        id: TOOL_ID__CONTENT_EXTRACT,
        name: 'Content Extract',
        description: 'Extract clean text, key bullets and numeric rows from raw html or text',
        type: 'data_analysis' as const,
        category: 'Information Retrieval',
        requiredPermissions: [{ id: 'basic_web', name: 'Basic Web Access', level: 'basic' }],
        tokenCost: 6,
        implementation: {
          type: 'built_in' as const,
          parameters: { content: 'string', maxBullets: 'number', maxNumericRows: 'number' },
        },
      },
      {
        id: TOOL_ID__SLACK_SEND_MESSAGE,
        name: 'Slack',
        description: 'Send Slack messages via Composio',
        type: 'api_call' as const,
        category: 'Communication',
        requiredPermissions: [{ id: 'slack_send', name: 'Slack Message Permission', level: 'intermediate' }],
        tokenCost: 15,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            type: 'object',
            required: ['channel', 'text'],
            properties: {
              channel: { type: 'string', description: 'Slack 频道名称或 ID' },
              text: { type: 'string', description: '消息内容' },
            },
          },
        },
      },
      {
        id: TOOL_ID__GMAIL_SEND_EMAIL,
        name: 'Gmail',
        description: 'Send or draft email via Composio',
        type: 'api_call' as const,
        category: 'Communication',
        requiredPermissions: [{ id: 'gmail_send', name: 'Gmail Permission', level: 'intermediate' }],
        tokenCost: 20,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            type: 'object',
            required: ['to', 'subject', 'body'],
            properties: {
              to: { type: 'string', description: '收件人邮箱' },
              subject: { type: 'string', description: '邮件主题' },
              body: { type: 'string', description: '邮件正文' },
              action: { type: 'string', enum: ['send', 'draft'], description: '发送或存为草稿' },
            },
          },
        },
      },
      {
        id: TOOL_ID__SEND_INTERNAL_MESSAGE,
        name: 'Send Internal Message',
        description: 'Send direct internal message to another agent',
        prompt: `当你需要通知其他 Agent 时，调用 ${TOOL_ID__SEND_INTERNAL_MESSAGE}。默认使用短版开工通知（任务一句话+截止点），仅当用户明确要求时再补充验收细节。只有拿到返回中的 messageId，才可以对用户确认“已发送”。`,
        type: 'api_call' as const,
        category: 'Communication',
        authFree: true,
        requiredPermissions: [{ id: 'inner_message_write', name: 'Inner Message Write', level: 'basic' }],
        tokenCost: 3,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            type: 'object',
            required: ['receiverAgentId', 'title', 'content'],
            additionalProperties: false,
            properties: {
              receiverAgentId: { type: 'string' },
              title: { type: 'string' },
              content: { type: 'string' },
              eventType: { type: 'string' },
              payload: { type: 'object' },
              dedupKey: { type: 'string' },
              maxAttempts: { type: 'number' },
            },
          },
        },
      },
      {
        id: TOOL_ID__GET_TOOL_SCHEMA,
        name: 'Get Tool Schema',
        description:
          '查询指定工具的参数契约（inputSchema），返回 required 字段、属性类型和枚举约束。在调用不熟悉的工具前，先用此工具查询参数格式。',
        prompt:
          '当你不确定某个工具的参数格式时，先调用 get-tool-schema 查询其 inputSchema，然后根据返回的参数契约正确构造 tool_call。不要猜测参数结构。注意：toolId 只能传工具列表中列出的工具 ID，不能传 Skill ID。Skill 是知识型指令（已通过 system message 注入），不是可调用的工具，无需也无法通过 get-tool-schema 查询。',
        type: 'api_call' as const,
        category: 'System',
        authFree: true,
        requiredPermissions: [],
        tokenCost: 1,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            type: 'object',
            required: ['toolId'],
            properties: {
              toolId: {
                type: 'string',
                description: `要查询的工具 ID（如 ${TOOL_ID__AGENT_LIST}）`,
              },
            },
          },
        },
      },
      {
        id: TOOL_ID__AGENT_LIST,
        name: 'Agents MCP List',
        description: 'List current agents with role/capability summaries and runtime status from Redis cache',
        prompt: `当用户询问“系统里有哪些agents/当前有哪些agent/agent列表”时，请优先调用 ${TOOL_ID__AGENT_LIST} 工具获取实时名单，再基于工具结果回答。`,
        type: 'data_analysis' as const,
        category: 'System Intelligence',
        requiredPermissions: [{ id: 'agent_registry_read', name: 'Agent Registry Read', level: 'basic' }],
        tokenCost: 3,
        implementation: {
          type: 'built_in' as const,
          parameters: { includeHidden: 'boolean', limit: 'number', agentId: 'string' },
        },
      },
      {
        id: TOOL_ID__AGENT_CREATE,
        name: 'Agents MCP Create Agent',
        description: 'Create a new agent via MCP with provider default api-key fallback',
        type: 'data_analysis' as const,
        category: 'System Intelligence',
        requiredPermissions: [{ id: 'agent_registry_write', name: 'Agent Registry Write', level: 'admin' }],
        tokenCost: 6,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            name: 'string',
            roleId: 'string',
            description: 'string',
            systemPrompt: 'string',
            model: 'object',
            modelId: 'string',
            provider: 'string',
            apiKeyId: 'string',
            capabilities: 'string[]',
            tools: 'string[]',
            permissions: 'string[]',
            learningAbility: 'number',
            isActive: 'boolean',
          },
        },
      },
      {
        id: TOOL_ID__AGENT_MODEL_LIST,
        name: 'Model MCP List Models',
        description: 'List models currently available in system registry',
        prompt: `当用户询问“系统里有哪些模型/当前有哪些模型/模型列表”时，请优先调用 ${TOOL_ID__AGENT_MODEL_LIST} 获取实时模型清单，再回答。`,
        type: 'data_analysis' as const,
        category: 'Model Management',
        requiredPermissions: [{ id: 'model_registry_read', name: 'Model Registry Read', level: 'basic' }],
        tokenCost: 3,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            provider: 'string',
            limit: 'number',
          },
        },
      },
      {
        id: TOOL_ID__AGENT_MODEL_ADD,
        name: 'Model MCP Add Model',
        description: 'Add a model into system model registry with deduplication',
        type: 'data_analysis' as const,
        category: 'Model Management',
        requiredPermissions: [{ id: 'model_registry_write', name: 'Model Registry Write', level: 'admin' }],
        tokenCost: 5,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            provider: 'string',
            model: 'string',
            name: 'string',
            id: 'string',
            maxTokens: 'number',
            temperature: 'number',
            topP: 'number',
          },
        },
      },
      {
        id: TOOL_ID__AGENT_SKILL_LIST,
        name: 'Skill MCP List Skills',
        description: 'List system skills with optional title fuzzy search',
        type: 'data_analysis' as const,
        category: 'Skill',
        requiredPermissions: [{ id: 'skill_read', name: 'Skill Read', level: 'basic' }],
        tokenCost: 2,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            title: 'string',
            status: 'string',
            category: 'string',
            includeMetadata: 'boolean',
            limit: 'number',
            page: 'number',
          },
        },
      },
      {
        id: TOOL_ID__AGENT_SKILL_CREATE,
        name: 'Skill MCP Create Skill',
        description: 'Create a new skill in system skill library',
        type: 'api_call' as const,
        category: 'Skill',
        requiredPermissions: [{ id: 'skill_write', name: 'Skill Write', level: 'intermediate' }],
        tokenCost: 4,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            title: 'string',
            name: 'string',
            description: 'string',
            category: 'string',
            tags: 'string[]',
            status: 'string',
            metadata: 'object',
            content: 'string',
            contentType: 'string',
          },
        },
      },
      {
        id: TOOL_ID__EMPLYEE_LOGS,
        name: 'Human Operation Log MCP List',
        description: 'List operation logs for the human bound to the requesting exclusive assistant',
        type: 'data_analysis' as const,
        category: 'Audit',
        requiredPermissions: [{ id: 'human_operation_log_read', name: 'Human Operation Log Read', level: 'basic' }],
        tokenCost: 4,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            from: 'string',
            to: 'string',
            action: 'string',
            resourceKeyword: 'string',
            success: 'boolean',
            statusCode: 'number',
            page: 'number',
            pageSize: 'number',
          },
        },
      },
      {
        id: TOOL_ID__MEETING_LIST,
        name: 'Meeting MCP List',
        description: 'List current meetings (without message details)',
        type: 'data_analysis' as const,
        category: 'Meeting',
        requiredPermissions: [{ id: 'meeting_read', name: 'Meeting Read', level: 'basic' }],
        tokenCost: 2,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            status: 'string',
            limit: 'number',
          },
        },
      },
      {
        id: TOOL_ID__MEETING_GET_DETAIL,
        name: 'Meeting MCP Get Detail',
        description: 'Get meeting detail with messages',
        type: 'api_call' as const,
        category: 'Meeting',
        requiredPermissions: [{ id: 'meeting_read', name: 'Meeting Read', level: 'basic' }],
        tokenCost: 3,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            meetingId: 'string',
          },
        },
      },
      {
        id: TOOL_ID__MEETING_SEND_MESSAGE,
        name: 'Meeting MCP Send Message',
        description: 'Send a message to a specific meeting',
        type: 'api_call' as const,
        category: 'Meeting',
        requiredPermissions: [{ id: 'meeting_write', name: 'Meeting Write', level: 'basic' }],
        tokenCost: 3,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            meetingId: 'string',
            content: 'string',
            type: 'string',
          },
        },
      },
      {
        id: TOOL_ID__MEETING_UPDATE_STATUS,
        name: 'Meeting MCP Update Status',
        description: 'Update meeting status (start/end/pause/resume)',
        type: 'api_call' as const,
        category: 'Meeting',
        requiredPermissions: [{ id: 'meeting_write', name: 'Meeting Write', level: 'intermediate' }],
        tokenCost: 4,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            meetingId: 'string',
            action: 'string',
          },
        },
      },
      {
        id: TOOL_ID__MEETING_SAVE_SUMMARY,
        name: 'Meeting MCP Save Summary',
        description: 'Save generated meeting summary content',
        type: 'api_call' as const,
        category: 'Meeting',
        requiredPermissions: [{ id: 'meeting_write', name: 'Meeting Write', level: 'intermediate' }],
        tokenCost: 5,
        implementation: {
          type: 'built_in' as const,
          parameters: {
            meetingId: 'string',
            summary: 'string',
            actionItems: 'string[]',
            decisions: 'string[]',
            overwrite: 'boolean',
          },
        },
      },
    ];

export const IMPLEMENTED_TOOL_IDS = [
  ...BUILTIN_TOOLS.map((tool) => tool.id),
];

/**
 * 终态工具 ID 集合：这些工具成功执行后，agent executor 立即终止 tool-calling 循环。
 * 从 BUILTIN_TOOLS 静态过滤，避免运行时 DB 查询。
 */
export const TERMINAL_TOOL_IDS: ReadonlySet<string> = new Set(
  BUILTIN_TOOLS.filter((t) => (t as any).terminal === true).map((t) => t.id),
);

/**
 * 免授权工具 ID 集合：所有 Agent 默认携带，无需 MCP Profile 或角色授权。
 * 从 BUILTIN_TOOLS 静态过滤，避免运行时 DB 查询。
 */
export const AUTH_FREE_TOOL_IDS: ReadonlySet<string> = new Set(
  BUILTIN_TOOLS.filter((t) => (t as any).authFree === true).map((t) => t.id),
);
