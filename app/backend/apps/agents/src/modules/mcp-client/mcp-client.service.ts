import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { EncryptionUtil } from '../../../../../src/shared/utils/encryption.util';
import {
  McpClientServer,
  McpClientServerDocument,
  McpClientTransport,
} from '../../schemas/mcp-client-server.schema';
import { Tool, ToolDocument } from '../../schemas/tool.schema';

/** 独立加密盐：与 agent key / provider key 的盐分离。 */
const MCP_CLIENT_HEADERS_SALT = 'ai-agent-team-mcp-client-salt';

export interface McpClientServerInput {
  name: string;
  transport: McpClientTransport;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  headers?: Record<string, string>;
  enabled?: boolean;
}

interface DiscoveredTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

/** 脱敏后的 server 视图（不含 headersCiphertext）。 */
interface McpClientServerView {
  id: string;
  name: string;
  transport: McpClientTransport;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  hasAuth: boolean;
  enabled: boolean;
  lastStatus?: string;
  lastCheckedAt?: Date;
  lastDiscoveredAt?: Date;
  discoveredToolCount: number;
  createdAt?: Date;
  updatedAt?: Date;
}

@Injectable()
export class McpClientService {
  private readonly logger = new Logger(McpClientService.name);

  constructor(
    @InjectModel(McpClientServer.name) private readonly serverModel: Model<McpClientServerDocument>,
    @InjectModel(Tool.name) private readonly toolModel: Model<ToolDocument>,
  ) {}

  // ---- CRUD ----

  async listServers(): Promise<McpClientServerView[]> {
    const rows = await this.serverModel.find().sort({ createdAt: 1 }).exec();
    return rows.map((row) => this.toView(row));
  }

  async getServer(id: string): Promise<McpClientServerView> {
    const server = await this.loadServer(id);
    return this.toView(server);
  }

  async createServer(input: McpClientServerInput): Promise<McpClientServerView> {
    const normalized = this.validateInput(input);
    const doc = await this.serverModel.create({
      id: uuidv4(),
      name: normalized.name,
      transport: normalized.transport,
      url: normalized.url,
      command: normalized.command,
      args: normalized.args || [],
      env: normalized.env,
      headersCiphertext: this.encryptHeaders(normalized.headers),
      enabled: normalized.enabled !== false,
      lastStatus: 'unknown',
      discoveredToolCount: 0,
    });
    this.logger.log(`MCP client server created: ${doc.id} (${doc.name})`);
    return this.toView(doc);
  }

  async updateServer(id: string, input: McpClientServerInput): Promise<McpClientServerView> {
    const server = await this.loadServer(id);
    const normalized = this.validateInput(input);

    const update: Record<string, unknown> = {
      name: normalized.name,
      transport: normalized.transport,
      url: normalized.url,
      command: normalized.command,
      args: normalized.args || [],
      env: normalized.env,
      enabled: normalized.enabled !== false,
    };

    // 鉴权 header：未传 `headers` 视为「不修改」；传空对象视为「清除」。
    if (normalized.headers !== undefined) {
      update.headersCiphertext = this.encryptHeaders(normalized.headers);
    }

    Object.assign(server, update);
    await server.save();
    this.logger.log(`MCP client server updated: ${server.id}`);
    return this.toView(server);
  }

  async deleteServer(id: string): Promise<void> {
    const server = await this.loadServer(id);
    await this.toolModel.deleteMany({ 'config.mcpServerId': id }).exec();
    await server.deleteOne();
    this.logger.log(`MCP client server deleted: ${id}`);
  }

  // ---- 连接测试 / 工具发现 ----

  async testConnection(id: string): Promise<{ ok: boolean; message: string; toolCount: number }> {
    const server = await this.loadServer(id);
    try {
      const { client, transport } = await this.connect(server);
      try {
        const { tools } = await client.listTools();
        await this.markStatus(server, 'connected', tools.length);
        return { ok: true, message: '连接成功', toolCount: tools.length };
      } finally {
        await this.closeQuietly(client, transport);
      }
    } catch (error) {
      await this.markStatus(server, 'error', 0);
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Unknown error',
        toolCount: 0,
      };
    }
  }

  async discover(id: string): Promise<{ tools: Array<{ toolId: string; name: string; description: string }>; count: number }> {
    const server = await this.loadServer(id);
    if (server.enabled === false) {
      throw new BadRequestException('MCP server is disabled');
    }

    const { client, transport } = await this.connect(server);
    let tools: DiscoveredTool[];
    try {
      const result = await client.listTools();
      tools = (result.tools || []).map((tool) => ({
        name: String(tool.name || '').trim(),
        description: String(tool.description || '').trim(),
        inputSchema: (tool.inputSchema || {}) as Record<string, unknown>,
      }));
    } finally {
      await this.closeQuietly(client, transport);
    }

    const validTools = tools.filter((tool) => tool.name);
    const discovered = await this.upsertDiscoveredTools(server, validTools);
    await this.markStatus(server, 'connected', discovered.length, true);
    return {
      tools: discovered.map((tool) => ({
        toolId: tool.toolId,
        name: tool.name,
        description: tool.description,
      })),
      count: discovered.length,
    };
  }

  async listDiscoveredTools(id: string): Promise<Array<{ toolId: string; name: string; description: string }>> {
    await this.loadServer(id);
    const tools = await this.toolModel
      .find({ 'config.mcpServerId': id })
      .sort({ id: 1 })
      .lean()
      .exec();
    return tools.map((tool) => ({
      toolId: String(tool.canonicalId || tool.id || ''),
      name: String(tool.name || ''),
      description: String(tool.description || ''),
    }));
  }

  // ---- 执行（供 dispatcher 动态工具分支调用） ----

  async callToolByServerId(serverId: string, toolName: string, args: unknown): Promise<unknown> {
    const server = await this.loadServer(serverId);
    if (server.enabled === false) {
      throw new Error(`MCP server is disabled: ${server.name}`);
    }

    const { client, transport } = await this.connect(server);
    try {
      const result = await client.callTool({ name: toolName, arguments: (args as Record<string, unknown>) || {} });
      const text = this.extractText(result);
      if (result.isError) {
        throw new Error(text || `MCP tool failed: ${toolName}`);
      }
      return { content: result.content, text };
    } finally {
      await this.closeQuietly(client, transport);
    }
  }

  // ---- 内部工具 ----

  private async loadServer(id: string): Promise<McpClientServerDocument> {
    const server = await this.serverModel.findOne({ id: String(id || '').trim() }).exec();
    if (!server) {
      throw new NotFoundException(`MCP client server not found: ${id}`);
    }
    return server;
  }

  private async connect(server: McpClientServer): Promise<{ client: Client; transport: Transport }> {
    const transport = this.buildTransport(server);
    const client = new Client({ name: 'seagull', version: '1.0.0' });
    await client.connect(transport);
    return { client, transport };
  }

  private buildTransport(server: McpClientServer): Transport {
    const headers = this.decryptHeaders(server);

    if (server.transport === 'stdio') {
      if (!server.command?.trim()) {
        throw new BadRequestException('stdio transport requires command');
      }
      return new StdioClientTransport({
        command: server.command.trim(),
        args: server.args || [],
        env: { ...process.env, ...(server.env || {}) },
        stderr: 'pipe',
      });
    }

    if (!server.url?.trim()) {
      throw new BadRequestException(`${server.transport} transport requires url`);
    }
    const url = new URL(server.url.trim());
    const requestInit = Object.keys(headers).length ? { headers } : undefined;

    if (server.transport === 'sse') {
      return new SSEClientTransport(url, requestInit ? { requestInit } : {});
    }
    return new StreamableHTTPClientTransport(url, requestInit ? { requestInit } : {});
  }

  private async closeQuietly(client: Client, transport: Transport): Promise<void> {
    try {
      await client.close();
    } catch (error) {
      this.logger.warn(`Failed to close MCP client: ${error instanceof Error ? error.message : 'unknown'}`);
    }
    try {
      await transport.close();
    } catch {
      // ignore close errors
    }
  }

  private async markStatus(server: McpClientServerDocument, status: string, toolCount: number, discovered = false): Promise<void> {
    server.lastStatus = status;
    server.lastCheckedAt = new Date();
    if (discovered) {
      server.lastDiscoveredAt = new Date();
      server.discoveredToolCount = toolCount;
    }
    await server.save();
  }

  private async upsertDiscoveredTools(
    server: McpClientServer,
    tools: DiscoveredTool[],
  ): Promise<Array<{ toolId: string; name: string; description: string }>> {
    const serverSegment = this.buildServerSegment(server);
    const upserted: Array<{ toolId: string; name: string; description: string }> = [];

    for (const tool of tools) {
      const toolSegment = this.normalizeSegment(tool.name);
      if (!toolSegment) continue;
      const toolId = `mcp.${serverSegment}.${toolSegment}`;
      const inputSchema =
        tool.inputSchema && typeof tool.inputSchema === 'object'
          ? tool.inputSchema
          : { type: 'object', properties: {} };

      await this.toolModel
        .updateOne(
          { id: toolId },
          {
            $set: {
              canonicalId: toolId,
              provider: 'mcp',
              namespace: serverSegment,
              toolkitId: toolId,
              resource: toolSegment,
              action: 'execute',
              name: tool.name,
              description: tool.description || '',
              type: 'api_call',
              category: 'MCP Tools',
              capabilitySet: ['mcp'],
              tags: ['mcp', serverSegment],
              status: 'active',
              deprecated: false,
              enabled: true,
              inputSchema,
              outputSchema: {},
              requiredPermissions: [],
              tokenCost: 0,
              config: { mcpServerId: server.id, mcpToolName: tool.name },
              implementation: { type: 'mcp_client', parameters: {} },
            },
            $setOnInsert: { id: toolId },
          },
          { upsert: true },
        )
        .exec();

      upserted.push({ toolId, name: tool.name, description: tool.description || '' });
    }

    // 清理本 server 已下线、本次未发现的历史动态工具。
    const activeToolIds = upserted.map((tool) => tool.toolId);
    if (activeToolIds.length) {
      await this.toolModel
        .deleteMany({ 'config.mcpServerId': server.id, id: { $nin: activeToolIds } })
        .exec();
    } else {
      await this.toolModel.deleteMany({ 'config.mcpServerId': server.id }).exec();
    }

    return upserted;
  }

  private extractText(result: unknown): string {
    const content = (result as { content?: unknown })?.content;
    if (!Array.isArray(content)) return '';
    return content
      .filter((item): item is { text: string } => {
        return !!item && typeof item === 'object' && (item as any)?.type === 'text' && typeof (item as any)?.text === 'string';
      })
      .map((item) => item.text)
      .join('\n');
  }

  private buildServerSegment(server: McpClientServer): string {
    const slug = this.normalizeSegment(server.name);
    if (slug) return slug;
    return `server-${String(server.id || '').replace(/[^a-z0-9-]/gi, '').slice(0, 8).toLowerCase() || 'x'}`;
  }

  private normalizeSegment(value: string): string {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
  }

  private validateInput(input: McpClientServerInput): {
    name: string;
    transport: McpClientTransport;
    url?: string;
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    headers?: Record<string, string>;
    enabled?: boolean;
  } {
    const name = String(input?.name || '').trim();
    if (!name) {
      throw new BadRequestException('name is required');
    }
    const transport = input.transport;
    if (!['streamable-http', 'sse', 'stdio'].includes(transport)) {
      throw new BadRequestException('invalid transport');
    }
    const url = input.url ? String(input.url).trim() : undefined;
    const command = input.command ? String(input.command).trim() : undefined;
    if (transport !== 'stdio' && !url) {
      throw new BadRequestException('url is required for http/sse transport');
    }
    if (transport === 'stdio' && !command) {
      throw new BadRequestException('command is required for stdio transport');
    }
    return {
      name,
      transport,
      url,
      command,
      args: Array.isArray(input.args) ? input.args.map((item) => String(item)) : [],
      env: input.env && typeof input.env === 'object' ? input.env : undefined,
      headers: input.headers && typeof input.headers === 'object' ? input.headers : undefined,
      enabled: input.enabled !== false,
    };
  }

  private encryptHeaders(headers?: Record<string, string>): string | undefined {
    if (!headers || Object.keys(headers).length === 0) return undefined;
    return EncryptionUtil.encryptWithSecret(JSON.stringify(headers), this.getEncryptionSecret(), MCP_CLIENT_HEADERS_SALT);
  }

  private decryptHeaders(server: McpClientServer): Record<string, string> {
    if (!server.headersCiphertext) return {};
    try {
      const parsed = JSON.parse(
        EncryptionUtil.decryptWithSecret(server.headersCiphertext, this.getEncryptionSecret(), MCP_CLIENT_HEADERS_SALT),
      );
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
    } catch (error) {
      this.logger.error(`Failed to decrypt MCP client headers for ${server.id}: ${error instanceof Error ? error.message : 'unknown'}`);
      return {};
    }
  }

  private getEncryptionSecret(): string {
    return String(process.env.ENCRYPTION_KEY || '').trim();
  }

  private toView(server: McpClientServer): McpClientServerView {
    return {
      id: server.id,
      name: server.name,
      transport: server.transport,
      url: server.url,
      command: server.command,
      args: server.args,
      env: server.env,
      hasAuth: !!server.headersCiphertext,
      enabled: server.enabled,
      lastStatus: server.lastStatus,
      lastCheckedAt: server.lastCheckedAt,
      lastDiscoveredAt: server.lastDiscoveredAt,
      discoveredToolCount: server.discoveredToolCount || 0,
      createdAt: (server as any).createdAt,
      updatedAt: (server as any).updatedAt,
    };
  }
}
