import { Injectable, Logger } from '@nestjs/common';
import { ConnectorHarnessRegistry } from '../harness/connector-harness.registry';
import { ConnectorHarness, LiveActivity } from '../contracts/harness.types';
import { TaskAcquisition } from '../contracts/task-acquisition.types';
import { WorkQueueService } from '../../work-queue/work-queue.service';

/**
 * 常驻 ConnectorDaemon（EXTERNAL_AGENT_LAUNCH_AND_TASK_ACQUISITION.MD §3.2，对齐 openrig daemon）：
 * - registerHarness：加载 harness，建立 session 所有权表。
 * - wake/probe：主动唤醒 + 存活性探测（委派给对应 harness）。
 * - sweepStalled：owner 停滞扫描（复用 WorkQueueService.sweepStalled）。
 * 会话所有权表 v1 用进程内 Map（单实例）；分布式持久化（Redis）属 REQ-008。
 */
@Injectable()
export class ConnectorDaemon {
  private readonly logger = new Logger(ConnectorDaemon.name);
  /** sessionId -> connectorType（session 所有权表，v1 进程内） */
  private readonly sessionOwnership = new Map<string, string>();

  constructor(
    private readonly harnessRegistry: ConnectorHarnessRegistry,
    private readonly workQueue: WorkQueueService,
  ) {}

  registerHarness(harness: ConnectorHarness): void {
    this.harnessRegistry.register(harness);
  }

  /** 记录 session 所有权：某 connectorType 的 harness owns 该 session */
  trackSession(sessionId: string, connectorType: string): void {
    this.sessionOwnership.set(String(sessionId || '').trim(), String(connectorType || '').trim());
  }

  resolveSessionOwner(sessionId: string): string | undefined {
    return this.sessionOwnership.get(String(sessionId || '').trim());
  }

  /** 主动唤醒：把任务投喂给 owner session（不是等 agent pull） */
  async wake(sessionId: string, task: TaskAcquisition): Promise<void> {
    const harness = this.resolveHarnessForSession(sessionId);
    if (!harness.wake) {
      this.logger.warn(`Harness ${harness.connectorType} does not support wake`);
      return;
    }
    await harness.wake(sessionId, task);
  }

  /** 存活性探测：working/idle/waiting */
  async probe(sessionId: string): Promise<LiveActivity> {
    const harness = this.resolveHarnessForSession(sessionId);
    if (!harness.probe) {
      return 'idle';
    }
    return harness.probe(sessionId);
  }

  /** owner 停滞扫描：回收租约过期的 in-progress 条目 */
  async sweepStalled(): Promise<number> {
    return this.workQueue.sweepStalled();
  }

  private resolveHarnessForSession(sessionId: string): ConnectorHarness {
    const connectorType = this.sessionOwnership.get(String(sessionId || '').trim());
    if (!connectorType) {
      throw new Error(`Session not tracked by daemon: ${sessionId}`);
    }
    return this.harnessRegistry.get(connectorType);
  }
}
