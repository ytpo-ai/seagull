import { Agent } from '@agent/schemas/agent.schema';
import { AIModel, ChatMessage, Task } from '@legacy/shared/types';

import { RuntimeRunContext } from '@agent/modules/runtime/runtime-orchestrator.service';

import { AgentContext } from '../agent.types';

export type AgentExecutionChannel = 'native';

export type AgentExecutionMode = 'detailed' | 'streaming';

export interface NativeToolExecutionContext {
  collaborationContext?: Record<string, unknown>;
  actor?: {
    employeeId?: string;
    role?: string;
  };
  taskType?: string;
  teamId?: string;
  preactivatedToolIds?: string[];
}

export interface AgentExecutorEngineInput {
  mode: AgentExecutionMode;
  channel: AgentExecutionChannel;
  agent: Agent;
  runtimeAgentId: string;
  task: Task;
  taskId: string;
  messages: ChatMessage[];
  runtimeContext: RuntimeRunContext;
  modelConfig: AIModel;
  context?: Partial<AgentContext>;
  onToken?: (token: string) => void;
  executeWithToolCalling: (
    agent: Agent,
    task: Task,
    initialMessages: ChatMessage[],
    modelConfig: AIModel,
    runtimeContext?: RuntimeRunContext,
    executionContext?: NativeToolExecutionContext,
  ) => Promise<string>;
}

export interface AgentExecutorEngineResult {
  response: string;
  tokenChunks?: number;
  usage?: {
    input?: number;
    output?: number;
    reasoning?: number;
    cacheRead?: number;
    cacheWrite?: number;
    total?: number;
  };
  cost?: number;
}
