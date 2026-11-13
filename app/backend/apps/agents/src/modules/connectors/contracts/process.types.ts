/**
 * cli-headless 进程生命周期（EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §3.2/§3.5/§3.6）。
 * 纯函数：exit 码映射 + 连接信息三件套环境变量 + launch 命令模板渲染。
 */

export interface LaunchInput {
  harness: string;
  agentId: string;
  scenario: string;
  task: { id: string; title: string; description: string };
  startConfig?: { enabledLayers?: string[]; disabledLayers?: string[] };
}

export type ProcessHandleStatus = 'starting' | 'running' | 'exited' | 'failed';

export interface ConnectorProcessHandle {
  launchId: string;
  sessionId: string;
  pid?: number;
  status: ProcessHandleStatus;
  exitCode?: number | null;
  startedAt: string;
}

export type LaunchOutcome = 'success' | 'failed';

/** 连接信息三件套环境变量（EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §3.5） */
export interface LaunchEnv {
  baseUrl: string;
  sessionId: string;
  agentApiKey: string;
}

export function buildLaunchEnv(env: LaunchEnv): Record<string, string> {
  return {
    SEAGULL_BASE_URL: env.baseUrl || '',
    SEAGULL_SESSION_ID: env.sessionId || '',
    SEAGULL_AGENT_API_KEY: env.agentApiKey || '',
  };
}

/** exit 码映射终态：0 = succeeded，非 0（含 signal 导致的 null）→ failed */
export function mapExitCode(exitCode: number | null | undefined): LaunchOutcome {
  return exitCode === 0 ? 'success' : 'failed';
}

/**
 * launch 命令模板渲染：把 {prompt} 占位符替换为任务描述（含 title + description）。
 * 无占位符时，命令原样返回（任务由 SEAGULL_SESSION_ID 注入拉取）。
 */
export function buildLaunchCommand(command: string[], task: LaunchInput['task']): string[] {
  const prompt = [task.title, task.description].filter(Boolean).join('\n');
  return command.map((seg) => (seg === '{prompt}' ? prompt : seg));
}
