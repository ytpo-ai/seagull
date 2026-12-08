import { Injectable } from '@nestjs/common';
import { ToolExecutionContext } from './tool-execution-context.type';
import { ToolExecutionService } from './tool-execution.service';
import { ToolRegistryService } from './tool-registry.service';
import { ToolHttpClient } from './tool-http-client.service';

@Injectable()
export class ToolService {
  constructor(
    private readonly registry: ToolRegistryService,
    private readonly execution: ToolExecutionService,
    private readonly toolHttpClient: ToolHttpClient,
  ) {}

  async seedBuiltinTools(mode: 'sync' | 'append' = 'sync'): Promise<void> {
    return this.registry.seedBuiltinTools(mode);
  }

  async getAllTools() {
    return this.registry.getAllTools();
  }

  async getAllToolsView() {
    return this.registry.getAllToolsView();
  }

  async getToolkits(query?: any) {
    return this.registry.getToolkits(query);
  }

  async getToolkit(id: string) {
    return this.registry.getToolkit(id);
  }

  async getToolRegistry(query: any) {
    return this.registry.getToolRegistry(query);
  }

  async getTopKToolRoutes(query: any) {
    return this.registry.getTopKToolRoutes(query);
  }

  async getTool(toolId: string) {
    return this.registry.getTool(toolId);
  }

  async getToolView(toolId: string) {
    return this.registry.getToolView(toolId);
  }

  async getToolInputContract(toolId: string) {
    return this.registry.getToolInputContract(toolId);
  }

  async getToolsByIds(toolIds: string[]) {
    return this.registry.getToolsByIds(toolIds);
  }

  /** 全员默认工具 ID（DB `builtinForAllBots` 驱动，运行时动态生效）。 */
  async getBuiltinForAllBotsToolIds() {
    return this.registry.getBuiltinForAllBotsToolIds();
  }

  async createTool(data: any) {
    return this.registry.createTool(data);
  }

  async updateTool(toolId: string, updates: any) {
    return this.registry.updateTool(toolId, updates);
  }

  async deleteTool(toolId: string) {
    return this.registry.deleteTool(toolId);
  }

  async executeTool(toolId: string, agentId: string, params: any, taskId?: string, executionContext?: ToolExecutionContext) {
    return this.execution.executeTool(toolId, agentId, params, taskId, executionContext);
  }

  /**
   * 内部 runtime 工具调用：物理走 HTTP 网关 + bot key（REQ-0169）。
   * 供 agent-executor 等内部调用点替换进程内直调。
   */
  async executeToolViaGateway(
    toolId: string,
    agentId: string,
    params: any,
    taskId?: string,
    executionContext?: ToolExecutionContext,
  ) {
    return this.toolHttpClient.executeTool(toolId, agentId, params, taskId, executionContext);
  }

  async getToolExecutions(agentId?: string, toolId?: string) {
    return this.registry.getToolExecutions(agentId, toolId);
  }

  async getToolExecutionsPage(query: any) {
    return this.registry.getToolExecutionsPage(query);
  }

  async getToolExecutionSummary() {
    return this.registry.getToolExecutionSummary();
  }

  async getToolExecutionStats() {
    return this.registry.getToolExecutionStats();
  }
}
