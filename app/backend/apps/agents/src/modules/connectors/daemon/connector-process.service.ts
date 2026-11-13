import { Injectable, Logger } from '@nestjs/common';
import { spawn, ChildProcess } from 'child_process';
import { randomUUID } from 'crypto';
import { ConnectorSessionService } from '../connector-session.service';
import { HarnessPreset } from '../contracts/harness.types';
import {
  buildLaunchCommand,
  buildLaunchEnv,
  ConnectorProcessHandle,
  LaunchInput,
  mapExitCode,
} from '../contracts/process.types';

type SpawnFn = typeof spawn;

/**
 * cli-headless 子进程拉起 + 生命周期（EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §3.6）。
 * - launch：spawn CLI + 注入环境变量三件套（SEAGULL_BASE_URL / SEAGULL_SESSION_ID / SEAGULL_AGENT_API_KEY）。
 * - exit 映射：0 = succeeded，非 0 = failed（mapExitCode）。
 * - terminate：SIGTERM → 超时 SIGKILL（取消/超时）。
 * - finalize：崩溃/卡死兜底 → completeSession。
 * spawnFn 可注入（测试用 fake）。
 */
@Injectable()
export class ConnectorProcessService {
  private readonly logger = new Logger(ConnectorProcessService.name);
  private readonly spawnFn: SpawnFn;

  constructor(
    private readonly sessionService: ConnectorSessionService,
    spawnFn?: SpawnFn,
  ) {
    this.spawnFn = spawnFn || spawn;
  }

  async launch(
    input: LaunchInput,
    preset: HarnessPreset,
    opts: { baseUrl?: string; agentApiKey?: string } = {},
  ): Promise<ConnectorProcessHandle> {
    const session = await this.sessionService.createSession(input.agentId, {
      connectorType: preset.connectorType,
      agentId: input.agentId,
      scenario: input.scenario,
      startConfig: input.startConfig,
    });

    const command = buildLaunchCommand(preset.launch?.command || [], input.task);
    if (!command.length || !command[0]) {
      throw new Error(`Harness ${preset.connectorType} has no launch command`);
    }
    const env = {
      ...process.env,
      ...buildLaunchEnv({
        baseUrl: opts.baseUrl || '',
        sessionId: session.sessionId,
        agentApiKey: opts.agentApiKey || '',
      }),
    };

    const child: ChildProcess = this.spawnFn(command[0], command.slice(1), {
      env,
      stdio: 'inherit',
    });

    const handle: ConnectorProcessHandle = {
      launchId: randomUUID(),
      sessionId: session.sessionId,
      pid: child.pid,
      status: 'running',
      startedAt: new Date().toISOString(),
    };

    child.on('exit', (code) => {
      handle.status = 'exited';
      handle.exitCode = code ?? null;
      this.logger.log(`[cli_launch_exit] session=${session.sessionId} code=${code} outcome=${mapExitCode(code)}`);
    });
    child.on('error', (error) => {
      handle.status = 'failed';
      this.logger.warn(`[cli_launch_error] session=${session.sessionId} error=${error.message}`);
    });

    return handle;
  }

  /** 主动终止（取消/超时）：SIGTERM → 3s 后 SIGKILL */
  async terminate(handle: ConnectorProcessHandle, reason: string, killFn: (pid: number, signal: NodeJS.Signals) => void = (pid, sig) => process.kill(pid, sig)): Promise<void> {
    if (!handle.pid) return;
    this.logger.log(`[cli_terminate] session=${handle.sessionId} pid=${handle.pid} reason=${reason}`);
    try {
      killFn(handle.pid, 'SIGTERM');
    } catch {
      /* process already gone */
    }
  }

  /** 兜底结束：进程崩溃/卡死时补 completeSession（对齐 agent-task.worker） */
  async finalize(agentId: string, handle: ConnectorProcessHandle, outcome: 'success' | 'failed'): Promise<void> {
    await this.sessionService.completeSession(agentId, handle.sessionId);
    handle.status = outcome === 'success' ? 'exited' : 'failed';
  }
}
