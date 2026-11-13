import type { AgentConnector } from './agent-connector.interface';
import type { TaskAcquisition } from './task-acquisition.types';

/**
 * 外部 agent 接入的两层 harness 契约（EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §3.3）。
 * - HarnessPreset：声明式快速接入（preset）。
 * - ConnectorHarness：代码级深度集成（harness contract），在 M2 AgentConnector SPI 之上扩展 daemon 协作。
 */

export type HarnessTransport = 'in-process' | 'http-own' | 'acp' | 'a2a';

export type WakeMode = 'spawn-inject' | 'http-push' | 'terminal-type';

export type LiveActivity = 'working' | 'idle' | 'waiting';

/** 简配置（快速接入）：声明式、零代码（对齐 openrig preset） */
export interface HarnessPreset {
  connectorType: string;
  transport: HarnessTransport;

  /** 启动命令（cli-headless 形态） */
  launch?: {
    command: string[];
    env: string[];
  };

  /** 唤醒方式（对齐 openrig 三种 wake 形态） */
  wake?: {
    mode: WakeMode;
    endpoint?: string;
  };
}

/** 完整契约（深度集成）：在 AgentConnector SPI 之上扩展 daemon 协作（对齐 openrig harness contract） */
export interface ConnectorHarness extends Omit<AgentConnector, 'id' | 'transport'> {
  readonly connectorType: string;
  readonly transport: HarnessTransport;

  /** daemon 协作：主动唤醒（把任务投喂给 owner session） */
  wake?(sessionId: string, task: TaskAcquisition): Promise<void>;

  /** daemon 协作：存活性探测（working/idle/waiting） */
  probe?(sessionId: string): Promise<LiveActivity>;

  /** daemon 协作：主动终止（超时/取消） */
  terminate?(sessionId: string, reason: string): Promise<void>;
}
