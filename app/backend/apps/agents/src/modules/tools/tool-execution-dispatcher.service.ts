import { Injectable } from '@nestjs/common';
import { Tool } from '../../schemas/tool.schema';
import { ToolExecutionContext } from './tool-execution-context.type';
import { ModelToolHandler, SkillToolHandler, AuditToolHandler, MeetingToolHandler, WebToolsService, AgentMasterToolHandler, CommunicationToolHandler, TaskToolHandler, AgentRoleToolHandler, CheckinToolHandler, NumberToolHandler, ProjectToolHandler } from './builtin';
import {
  TOOL_ID__AGENT_CREATE,
  TOOL_ID__AGENT_LIST,
  TOOL_ID__AGENT_SHOW,
  TOOL_ID__AGENT_ROLE_CREATE,
  TOOL_ID__AGENT_ROLE_DELETE,
  TOOL_ID__AGENT_ROLE_LIST,
  TOOL_ID__AGENT_ROLE_UPDATE,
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
  TOOL_ID__TASK_CREATE,
  TOOL_ID__TASK_LIST,
  TOOL_ID__TASK_GET,
  TOOL_ID__TASK_UPDATE,
  TOOL_ID__CHECKIN_CREATE,
  TOOL_ID__NUMBER_RESERVE,
  TOOL_ID__PROJECT_SHOW,
} from './builtin-tool-definitions';
import { IMPLEMENTED_TOOL_IDS } from './builtin-tool-catalog';
import { ToolRegistryService } from './tool-registry.service';
import { McpClientToolHandler } from '../mcp-client/mcp-client-tool-handler.service';

@Injectable()
export class ToolExecutionDispatcherService {
  constructor(
    private readonly modelToolHandler: ModelToolHandler,
    private readonly skillToolHandler: SkillToolHandler,
    private readonly auditToolHandler: AuditToolHandler,
    private readonly meetingToolHandler: MeetingToolHandler,
    private readonly webToolsService: WebToolsService,
    private readonly agentMasterToolHandler: AgentMasterToolHandler,
    private readonly agentRoleToolHandler: AgentRoleToolHandler,
    private readonly communicationToolHandler: CommunicationToolHandler,
    private readonly taskToolHandler: TaskToolHandler,
    private readonly checkinToolHandler: CheckinToolHandler,
    private readonly numberToolHandler: NumberToolHandler,
    private readonly projectToolHandler: ProjectToolHandler,
    private readonly toolRegistryService: ToolRegistryService,
    private readonly mcpClientToolHandler: McpClientToolHandler,
  ) {}

  async executeToolImplementation(
    tool: Tool,
    parameters: any,
    agentId?: string,
    executionContext?: ToolExecutionContext,
  ): Promise<any> {
    if (tool.implementation?.type === 'mcp_client') {
      return this.mcpClientToolHandler.callTool(tool, parameters, agentId);
    }

    switch (tool.id) {
      case TOOL_ID__WEB_SEARCH_EXA:
        return this.webToolsService.performWebSearchExa(parameters);
      case TOOL_ID__WEB_SEARCH_SERP:
        return this.webToolsService.performWebSearchSerp(parameters, agentId);
      case TOOL_ID__WEB_FETCH:
        return this.webToolsService.performWebFetch(parameters);
      case TOOL_ID__CONTENT_EXTRACT:
        return this.webToolsService.performContentExtract(parameters);
      case TOOL_ID__SLACK_SEND_MESSAGE:
        return this.communicationToolHandler.sendSlackMessage(parameters, agentId);
      case TOOL_ID__GMAIL_SEND_EMAIL:
        return this.communicationToolHandler.sendGmail(parameters, agentId);
      case TOOL_ID__SEND_INTERNAL_MESSAGE:
        return this.communicationToolHandler.sendInternalMessage(parameters, agentId);
      case TOOL_ID__AGENT_LIST:
        return this.agentMasterToolHandler.getAgentsMcpList(parameters, executionContext);
      case TOOL_ID__AGENT_SHOW:
        return this.agentMasterToolHandler.showAgentByMcp(parameters, agentId);
      case TOOL_ID__AGENT_CREATE:
        return this.agentMasterToolHandler.createAgentByMcp(parameters);
      case TOOL_ID__AGENT_ROLE_LIST:
        return this.agentRoleToolHandler.listAgentRolesByMcp(parameters);
      case TOOL_ID__AGENT_ROLE_CREATE:
        return this.agentRoleToolHandler.createAgentRoleByMcp(parameters);
      case TOOL_ID__AGENT_ROLE_UPDATE:
        return this.agentRoleToolHandler.updateAgentRoleByMcp(parameters);
      case TOOL_ID__AGENT_ROLE_DELETE:
        return this.agentRoleToolHandler.deleteAgentRoleByMcp(parameters);
      case TOOL_ID__AGENT_MODEL_LIST:
        return this.modelToolHandler.listSystemModels(parameters);
      case TOOL_ID__AGENT_MODEL_ADD:
        return this.modelToolHandler.addModelToSystem(parameters);
      case TOOL_ID__EMPLYEE_LOGS:
        return this.auditToolHandler.listHumanOperationLogs(parameters, agentId);
      case TOOL_ID__GET_TOOL_SCHEMA:
        return this.getToolSchema(parameters, executionContext);
      case TOOL_ID__AGENT_SKILL_LIST:
        return this.skillToolHandler.listSkillsByTitle(parameters);
      case TOOL_ID__AGENT_SKILL_CREATE:
        return this.skillToolHandler.createSkillByMcp(parameters);
      case TOOL_ID__MEETING_LIST:
        return this.meetingToolHandler.listMeetings(parameters);
      case TOOL_ID__MEETING_GET_DETAIL:
        return this.meetingToolHandler.getMeetingDetail(parameters);
      case TOOL_ID__MEETING_SEND_MESSAGE:
        return this.meetingToolHandler.sendMeetingMessage(parameters, agentId, executionContext);
      case TOOL_ID__MEETING_UPDATE_STATUS:
        return this.meetingToolHandler.updateMeetingStatus(parameters);
      case TOOL_ID__MEETING_SAVE_SUMMARY:
        return this.meetingToolHandler.saveMeetingSummary(parameters, agentId);
      case TOOL_ID__TASK_CREATE:
        return this.taskToolHandler.create(parameters, agentId);
      case TOOL_ID__TASK_LIST:
        return this.taskToolHandler.list(parameters);
      case TOOL_ID__TASK_GET:
        return this.taskToolHandler.get(parameters);
      case TOOL_ID__TASK_UPDATE:
        return this.taskToolHandler.update(parameters, agentId);
      case TOOL_ID__CHECKIN_CREATE:
        return this.checkinToolHandler.checkin(parameters, agentId);
      case TOOL_ID__NUMBER_RESERVE:
        return this.numberToolHandler.reserve(parameters, agentId);
      case TOOL_ID__PROJECT_SHOW:
        return this.projectToolHandler.show(parameters, agentId, executionContext);
      default:
        throw new Error(`Tool implementation not found: ${tool.id}`);
    }
  }

  getImplementedToolIds(): string[] {
    return IMPLEMENTED_TOOL_IDS;
  }

  private async getToolSchema(parameters: any, executionContext?: ToolExecutionContext): Promise<any> {
    const queriedToolId = String(parameters?.toolId || '').trim();
    if (!queriedToolId) {
      throw new Error('get-tool-schema requires toolId');
    }

    const assignedToolIds = new Set(
      (executionContext?.assignedToolIds || []).map((id) => String(id || '').trim()).filter(Boolean),
    );
    if (assignedToolIds.size > 0 && !assignedToolIds.has(queriedToolId)) {
      const looksLikeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(queriedToolId);
      const hint = looksLikeUuid
        ? `。该 ID 看起来是 Skill ID 而非工具 ID。Skill 是知识型指令（已通过 system message 注入），不是可调用的工具，请直接根据 Skill 注入的内容完成任务`
        : '';
      throw new Error(`tool schema access denied: ${queriedToolId}${hint}`);
    }

    const contract = await this.toolRegistryService.getToolInputContract(queriedToolId);
    if (!contract?.schema) {
      return {
        toolId: queriedToolId,
        found: false,
        message: `工具 ${queriedToolId} 未找到或没有参数定义`,
      };
    }

    return {
      toolId: contract.toolId,
      found: true,
      schema: contract.schema,
      hint: this.buildToolSchemaHint(contract.toolId, contract.schema),
    };
  }

  private buildToolSchemaHint(toolId: string, schema: Record<string, unknown>): string | null {
    const properties = (schema as any)?.properties;
    if (!properties || typeof properties !== 'object') {
      return null;
    }

    const required = new Set(
      Array.isArray((schema as any).required)
        ? (schema as any).required.map((item: unknown) => String(item || '').trim()).filter(Boolean)
        : [],
    );

    const rows = Object.entries(properties as Record<string, any>);
    if (!rows.length) {
      return null;
    }

    const lines = [`工具参数契约 ${toolId}:`];
    if (required.size > 0) {
      lines.push(`required: [${Array.from(required).join(', ')}]`);
    }
    if ((schema as any).additionalProperties === false) {
      lines.push('additionalProperties: false');
    }
    lines.push('properties:');
    for (const [key, spec] of rows) {
      const type = String(spec?.type || 'any');
      const enumText = Array.isArray(spec?.enum) ? `, enum=${JSON.stringify(spec.enum)}` : '';
      const requiredText = required.has(key) ? ' (required)' : '';
      const description = String(spec?.description || '').trim();
      const descText = description ? ` - ${description}` : '';
      lines.push(`  ${key}: ${type}${enumText}${requiredText}${descText}`);
    }

    return lines.join('\n');
  }
}
