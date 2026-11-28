import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Agent, AgentDocument } from '../../schemas/agent.schema';
import { AUTH_FREE_TOOL_IDS } from '../tools/builtin-tool-catalog';
import { ToolRegistryService } from '../tools/tool-registry.service';
import { ToolExecutionService } from '../tools/tool-execution.service';
import type { CallToolResult, McpAuthContext, McpExecutionAuth, McpTool } from './mcp.types';
import { McpRpcError } from './mcp.types';

/** `initialize` 协商时回显的协议版本（不含未知版本）。 */
const SUPPORTED_PROTOCOL_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18'];

/**
 * Seagull MCP 端点（REQ-0174）领域服务：JSON-RPC 方法实现 + 工具集合/执行委托。
 * 复用 `ToolRegistryService`（工具投影）与 `ToolExecutionService`（执行 + 鉴权），
 * 鉴权上下文由 controller 预先解析后传入。
 */
@Injectable()
export class McpService {
  private readonly serverInfo = { name: 'seagull', version: '1.0.0' };

  constructor(
    @InjectModel(Agent.name) private readonly agentModel: Model<AgentDocument>,
    private readonly toolRegistryService: ToolRegistryService,
    private readonly toolExecutionService: ToolExecutionService,
  ) {}

  /** `initialize`：协议版本协商 + 能力声明（本版仅 `tools`）。 */
  initialize(params?: { protocolVersion?: string }): Record<string, unknown> {
    const requested = String(params?.protocolVersion || '').trim();
    const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
      ? requested
      : '2024-11-05';
    return {
      protocolVersion,
      capabilities: { tools: {} },
      serverInfo: this.serverInfo,
    };
  }

  /** `tools/list`：按鉴权上下文返回工具集合（bot key 单 agent / project key 并集）。 */
  async listTools(auth: McpAuthContext): Promise<{ tools: McpTool[] }> {
    const toolIds = await this.resolveToolIds(auth);
    const tools = await this.toolRegistryService.getToolsByIds([...toolIds]);
    return { tools: tools.map((tool) => this.toolRegistryService.toMcpTool(tool)) };
  }

  /** `tools/call`：委托 `ToolExecutionService.executeTool`；工具级失败映射为 `isError: true`。 */
  async callTool(auth: McpAuthContext, name: unknown, args: unknown): Promise<CallToolResult> {
    if (typeof name !== 'string' || name.trim() === '') {
      throw new McpRpcError(-32602, 'Invalid params: missing tool name');
    }
    const { agentId, parameters, executionAuth } = this.resolveCallTarget(auth, args);
    try {
      const execution = await this.toolExecutionService.executeTool(
        name.trim(),
        agentId,
        parameters,
        undefined,
        { auth: executionAuth },
      );
      const plain = this.toPlain(execution);
      return {
        content: [{ type: 'text', text: JSON.stringify(plain?.result ?? plain ?? null) }],
        isError: false,
      };
    } catch (error) {
      return {
        content: [
          {
            type: 'text',
            text: error instanceof Error ? error.message : String(error || 'unknown error'),
          },
        ],
        isError: true,
      };
    }
  }

  /** bot key 鉴权时的活跃性校验（`agent-api-key` 要求 agent active，REQ-0168）。 */
  async isActiveAgent(agentId: string): Promise<boolean> {
    const agent = await this.loadAgent(agentId);
    return agent?.isActive === true;
  }

  private resolveCallTarget(
    auth: McpAuthContext,
    args: unknown,
  ): { agentId: string; parameters: unknown; executionAuth: McpExecutionAuth } {
    if (auth.mode === 'agent-api-key') {
      return {
        agentId: auth.agentId,
        parameters: args,
        executionAuth: { mode: 'agent-api-key', keyId: auth.keyId },
      };
    }
    const { agentId, parameters } = this.extractAgentId(args);
    if (!agentId) {
      throw new McpRpcError(-32602, 'Invalid params: missing agentId in arguments (project key)');
    }
    return {
      agentId,
      parameters,
      executionAuth: {
        mode: 'project-api-key',
        projectId: auth.projectId,
        allowedAgentIds: auth.allowedAgentIds,
        keyId: auth.keyId,
      },
    };
  }

  /** 从 `arguments` 中剥离保留键 `agentId`（project key 的目标 agent 选择器）。 */
  private extractAgentId(args: unknown): { agentId: string; parameters: unknown } {
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      return { agentId: '', parameters: args };
    }
    const record = args as Record<string, unknown>;
    const agentId = String(record.agentId ?? '').trim();
    const { agentId: _ignored, ...rest } = record;
    return { agentId, parameters: rest };
  }

  /** 汇总鉴权上下文下的工具 id 集合（已并入 AUTH_FREE_TOOL_IDS）。 */
  private async resolveToolIds(auth: McpAuthContext): Promise<Set<string>> {
    const ids = new Set<string>(AUTH_FREE_TOOL_IDS);
    if (auth.mode === 'agent-api-key') {
      const agent = await this.loadAgent(auth.agentId);
      if (!agent || agent.isActive !== true) {
        throw new Error('Agent not found or inactive');
      }
      for (const id of agent.tools || []) {
        const normalized = String(id || '').trim();
        if (normalized) ids.add(normalized);
      }
      return ids;
    }
    for (const agent of await this.resolveProjectAgents(auth)) {
      for (const id of agent.tools || []) {
        const normalized = String(id || '').trim();
        if (normalized) ids.add(normalized);
      }
    }
    return ids;
  }

  /** project key：解析允许 agent 集合（白名单为空 = 项目全部 agent）。 */
  private async resolveProjectAgents(
    auth: Extract<McpAuthContext, { mode: 'project-api-key' }>,
  ): Promise<Array<{ id?: string; _id?: unknown; tools?: string[] }>> {
    const agents = await this.agentModel
      .find({ projectId: auth.projectId })
      .select({ id: 1, tools: 1 })
      .lean()
      .exec();
    const allowed = (auth.allowedAgentIds || [])
      .map((id) => String(id || '').trim())
      .filter(Boolean);
    if (allowed.length === 0) return agents;

    const allowedSet = new Set(allowed);
    return agents.filter((agent) => {
      const publicId = String((agent as any).id || '').trim();
      const objectId = String((agent as any)._id || '').trim();
      return allowedSet.has(publicId) || (objectId !== '' && allowedSet.has(objectId));
    });
  }

  private async loadAgent(agentId: string): Promise<{ id?: string; isActive?: boolean; tools?: string[] } | null> {
    const lookup: Record<string, unknown> = { id: agentId };
    if (Types.ObjectId.isValid(agentId)) {
      lookup.$or = [{ id: agentId }, { _id: new Types.ObjectId(agentId) }];
      delete lookup.id;
    }
    return this.agentModel
      .findOne(lookup)
      .select({ id: 1, tools: 1, isActive: 1 })
      .lean()
      .exec();
  }

  private toPlain(value: unknown): Record<string, unknown> | undefined {
    const doc = value as { toObject?: () => Record<string, unknown> } | null | undefined;
    if (doc && typeof doc.toObject === 'function') return doc.toObject();
    return value as Record<string, unknown> | undefined;
  }
}
