/**
 * bootstrap worker（独立常驻进程，REQ-0187）。
 * brpop 消费 `bootstrap:command:queue`，按 commandType 分发到分步执行器，
 * 幂等去重 + 重试 + 死信 + 进度回推（publish 到 bootstrap:progress）。
 *
 * 运行：cd app/backend && npx ts-node -r tsconfig-paths/register scripts/bootstrap/bootstrap-worker.ts
 */
import 'reflect-metadata';
import { RedisService } from '../../libs/infra/src/redis.service';
import {
  BOOTSTRAP_COMMAND_QUEUE_KEY,
  BOOTSTRAP_PROGRESS_CHANNEL,
  BOOTSTRAP_DEAD_LETTER_KEY,
  BootstrapCommand,
} from '../../libs/common/src/bootstrap.constants';
import { bootstrapEnv } from '../shared/env-loader';
import {
  stepAdminInit,
  stepChannelsInit,
  stepModelsInit,
  stepRolesToolsBotsInit,
  stepOnboardingDataInit,
} from './bootstrap-steps';

const DEDUP_TTL_SECONDS = 24 * 60 * 60;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function dispatch(command: BootstrapCommand): Promise<Record<string, unknown>> {
  switch (command.commandType) {
    case 'admin.init':
      return stepAdminInit(command.payload);
    case 'channels.init':
      return stepChannelsInit(command.payload);
    case 'models.init':
      return stepModelsInit();
    case 'roles-tools-bots.init':
      return stepRolesToolsBotsInit(command.payload);
    case 'onboarding-data.init':
      return stepOnboardingDataInit();
    default:
      throw new Error(`Unsupported command type: ${String((command as { commandType?: string }).commandType)}`);
  }
}

async function main(): Promise<void> {
  bootstrapEnv();
  const redis = new RedisService();

  // eslint-disable-next-line no-constant-condition
  while (true) {
    if (!redis.isReady()) {
      await sleep(1000);
      continue;
    }

    const raw = await redis.brpop(BOOTSTRAP_COMMAND_QUEUE_KEY, 2);
    if (!raw) continue;

    let command: BootstrapCommand;
    try {
      command = JSON.parse(raw) as BootstrapCommand;
    } catch {
      // eslint-disable-next-line no-console
      console.warn('[bootstrap-worker] ignored malformed command payload');
      continue;
    }

    if (!command?.requestId || !command?.commandType) {
      // eslint-disable-next-line no-console
      console.warn('[bootstrap-worker] ignored invalid command payload');
      continue;
    }

    const dedupKey = `bootstrap:processed:${command.requestId}`;
    const alreadyProcessed = await redis.get(dedupKey);
    if (alreadyProcessed) {
      // eslint-disable-next-line no-console
      console.log(`[bootstrap-worker] skip duplicated command requestId=${command.requestId}`);
      continue;
    }

    await redis.publish(BOOTSTRAP_PROGRESS_CHANNEL, {
      requestId: command.requestId,
      commandType: command.commandType,
      status: 'running',
    });

    try {
      const result = await dispatch(command);
      await redis.set(dedupKey, '1', DEDUP_TTL_SECONDS);
      await redis.publish(BOOTSTRAP_PROGRESS_CHANNEL, {
        requestId: command.requestId,
        commandType: command.commandType,
        status: 'completed',
        message: JSON.stringify(result),
        finishedAt: new Date().toISOString(),
      });
      // eslint-disable-next-line no-console
      console.log(`[bootstrap-worker] completed ${command.commandType} requestId=${command.requestId}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const nextAttempt = Number(command.attempt || 1) + 1;
      const maxAttempts = Math.max(1, Number(command.maxAttempts || 3));

      if (nextAttempt <= maxAttempts) {
        await redis.lpush(
          BOOTSTRAP_COMMAND_QUEUE_KEY,
          JSON.stringify({ ...command, attempt: nextAttempt }),
        );
        // eslint-disable-next-line no-console
        console.warn(`[bootstrap-worker] retry ${command.commandType} attempt=${nextAttempt}/${maxAttempts}: ${message}`);
      } else {
        await redis.lpush(
          BOOTSTRAP_DEAD_LETTER_KEY,
          JSON.stringify({ ...command, failedAt: new Date().toISOString(), error: message }),
        );
        // eslint-disable-next-line no-console
        console.error(`[bootstrap-worker] dead-letter ${command.commandType} requestId=${command.requestId}: ${message}`);
      }

      await redis.publish(BOOTSTRAP_PROGRESS_CHANNEL, {
        requestId: command.requestId,
        commandType: command.commandType,
        status: 'failed',
        message,
        finishedAt: new Date().toISOString(),
      });
    }
  }
}

if (require.main === module) {
  process.on('SIGINT', () => process.exit(0));
  process.on('SIGTERM', () => process.exit(0));

  main().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    // eslint-disable-next-line no-console
    console.error(`[bootstrap-worker] fatal: ${message}`);
    process.exit(1);
  });
}
