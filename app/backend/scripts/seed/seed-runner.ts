import { NestFactory } from '@nestjs/core';
import { createRequire } from 'module';

type SeedName = 'builtin-tools' | 'system-schedules' | 'meeting-monitor';

type SeedMode = 'sync' | 'append';

const ALL_SEEDS: SeedName[] = ['builtin-tools', 'system-schedules', 'meeting-monitor'];

const localRequire = createRequire(__filename);

function parseArgs(args: string[]) {
  const onlyArg = args.find((arg) => arg.startsWith('--only='));
  const only = onlyArg
    ? onlyArg
        .replace('--only=', '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

  const modeArg = args.find((arg) => arg.startsWith('--mode='));
  const modeRaw = modeArg ? modeArg.replace('--mode=', '').trim().toLowerCase() : 'sync';
  if (modeRaw && !['sync', 'append'].includes(modeRaw)) {
    throw new Error(`Unsupported seed mode: ${modeRaw}`);
  }
  const mode: SeedMode = modeRaw === 'append' ? 'append' : 'sync';

  return {
    all: args.includes('--all'),
    dryRun: args.includes('--dry-run'),
    force: args.includes('--force'),
    only,
    mode,
  };
}

function resolveSeeds(only: string[], useAll: boolean): SeedName[] {
  if (only.length > 0) {
    const invalid = only.filter((name) => !ALL_SEEDS.includes(name as SeedName));
    if (invalid.length) {
      throw new Error(`Unsupported seed names: ${invalid.join(', ')}`);
    }
    return Array.from(new Set(only)) as SeedName[];
  }

  if (useAll) {
    return [...ALL_SEEDS];
  }

  throw new Error('No seeds selected. Use --all or --only=<seed1,seed2>.');
}

async function run(): Promise<void> {
  const { all, dryRun, force, only, mode } = parseArgs(process.argv.slice(2));
  const selectedSeeds = resolveSeeds(only, all);

  if (force) {
    console.log('[seed] --force enabled');
  }

  const needsLegacyApp = selectedSeeds.some((seed) => ['meeting-monitor', 'system-schedules'].includes(seed));

  const { AppModule, seedSystemSchedules } = needsLegacyApp
    ? loadLegacySeedDependencies()
    : { AppModule: null, seedSystemSchedules: null };

  const runWithLegacyApp = async <T>(handler: (app: any) => Promise<T>): Promise<T> => {
    if (!needsLegacyApp) {
      throw new Error('Legacy app context not initialized');
    }
    const app = await NestFactory.createApplicationContext(AppModule);
    try {
      return await handler(app);
    } finally {
      try {
        await app.close();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[seed] legacy app close warning: ${message}`);
      }
    }
  };

  for (const seed of selectedSeeds) {
    console.log(`[seed] start ${seed}`);

    if (seed === 'builtin-tools') {
      const { seedBuiltinTools } = localRequire('./builtin-tool-seed');
      const result = await seedBuiltinTools(mode, { dryRun });
      console.log(
        `[seed] builtin-tools: mode=${result.mode}, created=${result.created}, updated=${result.updated}, skipped=${result.skipped}, dryRun=${result.dryRun}`,
      );
    }

    if (seed === 'meeting-monitor') {
      if (dryRun) {
        console.log('[seed] meeting-monitor: dry-run skip (requires Nest context write)');
      } else {
        const result: any = await runWithLegacyApp((app) => seedSystemSchedules(app, { only: ['meeting-monitor'] }));
        console.log(`[seed] meeting-monitor: total=${result.total}, enabled=${result.enabled}, seeded=${result.seeded.join(',')}`);
      }
    }

    if (seed === 'system-schedules') {
      if (dryRun) {
        console.log('[seed] system-schedules: dry-run skip (requires Nest context write)');
      } else {
        const result: any = await runWithLegacyApp((app) => seedSystemSchedules(app));
        console.log(`[seed] system-schedules: total=${result.total}, enabled=${result.enabled}, seeded=${result.seeded.join(',')}`);
      }
    }

    console.log(`[seed] done ${seed}`);
  }
}

function loadLegacySeedDependencies() {
  const { AppModule } = localRequire('../../src/app.module');
  const { seedSystemSchedules } = localRequire('./system-schedule');
  return {
    AppModule,
    seedSystemSchedules,
  };
}

run().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[seed] failed: ${message}`);
  process.exit(1);
});
