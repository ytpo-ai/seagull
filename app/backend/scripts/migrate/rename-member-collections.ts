import mongoose from 'mongoose';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

const RENAMES: Array<{ from: string; to: string }> = [
  { from: 'employees', to: 'u_employees' },
  { from: 'invitations', to: 'u_invitations' },
];

function parseArgs(argv: string[]): { dryRun: boolean } {
  return { dryRun: argv.includes('--dry-run') };
}

async function renameCollections(options: { dryRun: boolean }): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not ready');
  }

  const collections = await db.listCollections().toArray();
  const existing = new Set(collections.map((c) => c.name));

  for (const { from, to } of RENAMES) {
    if (!existing.has(from)) {
      console.log(`[migrate:rename-member-collections] source collection ${from} not found, skip`);
      continue;
    }
    if (existing.has(to)) {
      console.log(`[migrate:rename-member-collections] target ${to} already exists, skip (source ${from} kept)`);
      continue;
    }

    const documentCount = await db.collection(from).countDocuments({});
    if (options.dryRun) {
      console.log(
        `[migrate:rename-member-collections] dryRun=true from=${from} to=${to} documents=${documentCount} action=skip_rename`,
      );
      continue;
    }

    await db.collection(from).rename(to);
    console.log(`[migrate:rename-member-collections] renamed ${from} -> ${to} documents=${documentCount}`);
  }
}

async function run(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  bootstrapEnv();
  await mongoose.connect(getMongoUri());

  try {
    await renameCollections(options);
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[migrate:rename-member-collections] failed: ${message}`);
  process.exit(1);
});
