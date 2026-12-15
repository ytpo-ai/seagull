/**
 * bootstrap 状态与数据读取助手（REQ-0187）。
 * - 读取 app/data/seed/manifest.json 版本号
 * - 读写 system_bootstrap 集合
 * - 判断是否已有管理员
 * 供独立 worker 使用（直接操作 mongoose.connection.db，不依赖 Nest 上下文）。
 */
import { readFileSync, existsSync } from 'fs';
import { resolve, join } from 'path';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

export const SEED_ROOT = resolve(__dirname, '../../../data/seed');

export type BootstrapRecord = {
  _id?: unknown;
  status?: string;
  seedManifestVersion?: number;
  installedTeamTemplate?: string;
  defaultModelId?: string;
  defaultProviderId?: string;
  steps?: Record<string, unknown>;
  createdAt?: Date;
  updatedAt?: Date;
};

const BOOTSTRAP_COLLECTION = 'system_bootstrap';

export function readJson<T>(filePath: string): T {
  if (!existsSync(filePath)) {
    throw new Error(`Seed data file not found: ${filePath}`);
  }
  return JSON.parse(readFileSync(filePath, 'utf-8')) as T;
}

export function loadManifest(): { version: number; bundles?: Record<string, unknown> } {
  return readJson<{ version: number; bundles?: Record<string, unknown> }>(join(SEED_ROOT, 'manifest.json'));
}

export function loadManifestVersion(): number {
  return Number(loadManifest().version || 0);
}

export async function getBootstrapRecord(db: mongoose.mongo.Db): Promise<BootstrapRecord | null> {
  const doc = await db.collection(BOOTSTRAP_COLLECTION).findOne({});
  return (doc as BootstrapRecord | null) || null;
}

export async function upsertBootstrapRecord(db: mongoose.mongo.Db, patch: Partial<BootstrapRecord>): Promise<void> {
  const now = new Date();
  await db.collection(BOOTSTRAP_COLLECTION).updateOne(
    {},
    { $set: { ...patch, updatedAt: now }, $setOnInsert: { id: uuidv4(), createdAt: now } },
    { upsert: true },
  );
}

export async function setStepState(
  db: mongoose.mongo.Db,
  step: string,
  state: {
    status?: string;
    startedAt?: Date;
    finishedAt?: Date;
    error?: string;
    imported?: number;
    total?: number;
  },
): Promise<void> {
  const record = (await getBootstrapRecord(db)) || {};
  const steps = (record.steps || {}) as Record<string, unknown>;
  steps[step] = { ...((steps[step] as Record<string, unknown>) || {}), ...state };
  await upsertBootstrapRecord(db, { steps });
}

export async function hasAdmin(db: mongoose.mongo.Db): Promise<boolean> {
  const found = await db.collection('u_employees').findOne({ type: 'human', role: 'founder' });
  return Boolean(found);
}
