import mongoose, { Schema } from 'mongoose';
import {
  BUILTIN_TOOLS,
  IMPLEMENTED_TOOL_IDS,
  INITIAL_BUILTIN_FOR_ALL_BOTS_TOOL_IDS,
} from '../../apps/agents/src/modules/tools/builtin-tool-catalog';
import { bootstrapEnv, getMongoUri } from '../shared/env-loader';

type SeedMode = 'sync' | 'append' | 'rebuild';

type BuiltinTool = (typeof BUILTIN_TOOLS)[number];

interface ParsedToolIdentity {
  provider: string;
  namespace: string;
  toolkit: string;
  toolkitId: string;
  resource: string;
  action: string;
}

export const TOOL_IDS_TO_PURGE_ON_SYNC = [
  'builtin.work.task.update-status',
  'builtin.sys-mg.internal.agent-admin.list-agents',
  'builtin.data-analysis.internal.content-analysis.extract',
  'builtin.web-retrieval.internal.web-fetch.fetch',
  'builtin.web-retrieval.internal.web-search.exa',
  'builtin.sys-mg.internal.content.extract',
  'builtin.sys-mg.internal.agent-master.create-agent',
  'builtin.sys-mg.internal.agent-master.list-agents',
  'builtin.sys-mg.internal.agent.create',
  'builtin.sys-mg.internal.agent.list',
  'builtin.sys-mg.internal.agent-role-master.create-role',
  'builtin.sys-mg.internal.agent-role-master.delete-role',
  'builtin.sys-mg.internal.agent-role-master.list-roles',
  'builtin.sys-mg.internal.agent-role-master.update-role',
  'builtin.sys-mg.internal.agent-role.create',
  'builtin.sys-mg.internal.agent-role.delete',
  'builtin.sys-mg.internal.agent-role.list',
  'builtin.sys-mg.internal.agent-role.update',
  'builtin.sys-mg.internal.agent-memory.create',
  'builtin.sys-mg.internal.agent-memory.list',
  'builtin.sys-mg.internal.memory.append-memo',
  'builtin.sys-mg.internal.memory.search-memo',
  'builtin.sys-mg.internal.memory.create',
  'builtin.sys-mg.internal.memory.list',
  'builtin.sys-mg.internal.rd-related.docs-read',
  'builtin.sys-mg.internal.rd-related.docs-write',
  'builtin.sys-mg.internal.rd-related.repo-read',
  'builtin.sys-mg.internal.rd-related.repo-writer',
  'builtin.sys-mg.internal.docs.write',
  'builtin.sys-mg.internal.repo.write',
  'builtin.sys-mg.internal.rd-related.updates-read',
  'builtin.sys-mg.internal.tool-meta.get-tool-schema',
  'builtin.sys-mg.internal.tool-schema.get',
  'builtin.sys-mg.mcp.audit.list-human-operation-log',
  'builtin.sys-mg.mcp.inner-message.send-internal-message',
  'builtin.sys-mg.mcp.meeting.get-detail',
  'builtin.sys-mg.mcp.meeting.list-meetings',
  'builtin.sys-mg.mcp.meeting.send-message',
  'builtin.sys-mg.mcp.model-admin.add-model',
  'builtin.sys-mg.mcp.model-admin.list-models',
  'builtin.sys-mg.mcp.model.create',
  'builtin.sys-mg.mcp.model.list',
  'builtin.sys-mg.mcp.orchestration.create-plan',
  'builtin.sys-mg.mcp.orchestration.get-plan',
  'builtin.sys-mg.mcp.orchestration.list-plans',
  'builtin.sys-mg.mcp.orchestration.plan-initialize',
  'builtin.sys-mg.mcp.orchestration.run-plan',
  'builtin.sys-mg.mcp.orchestration.update-plan',
  'builtin.sys-mg.mcp.prompt-registry.get-template',
  'builtin.sys-mg.mcp.prompt-registry.list-templates',
  'builtin.sys-mg.mcp.prompt-registry.save-template',
  'builtin.sys-mg.mcp.rd-intelligence.docs-heat-run',
  'builtin.sys-mg.mcp.rd-intelligence.engineering-statistics-run',
  'builtin.sys-mg.internal.commit.list',
  'builtin.sys-mg.internal.docs.read',
  'builtin.sys-mg.internal.repo.read',
  'builtin.sys-mg.mcp.docs-heat.run',
  'builtin.sys-mg.mcp.engineering-statistics.run',
  'builtin.sys-mg.mcp.skill-master.create-skill',
  'builtin.sys-mg.mcp.skill-master.list-skills',
  'builtin.sys-mg.mcp.skill.create',
  'builtin.sys-mg.mcp.skill.list',
  'builtin.engineering.commit.list',
  'builtin.engineering.docs.read',
  'builtin.engineering.repo.read',
  'builtin.engineering.internal.commit.list',
  'builtin.engineering.internal.docs.read',
  'builtin.engineering.internal.docs.write',
  'builtin.engineering.internal.repo.read',
  'builtin.engineering.internal.repo.write',
  'builtin.engineering.mcp.docs-heat.run',
  'builtin.engineering.mcp.statistics.run',
  'builtin.engineering.docs-heat.run',
  'builtin.engineering.statistics.run',
  'code-docs-mcp',
  'code-docs-reader',
  'code-updates-mcp',
  'code-updates-reader',
  'websearch',
  'webfetch',
  'content_extract',
  'slack',
  'gmail',
  'repo-read',
  'gh-repo-docs-reader-mcp',
  'gh-repo-updates-mcp',
  'local-repo-docs-reader',
  'local-repo-updates-reader',
  'agents_mcp_list',
  'model_mcp_list_models',
  'model_mcp_search_latest',
  'model_mcp_add_model',
  'memo_mcp_search',
  'memo_mcp_append',
  'human_operation_log_mcp_list',
  'orchestration_create_plan',
  'orchestration_update_plan',
  'orchestration_run_plan',
  'orchestration_get_plan',
  'orchestration_list_plans',
  'orchestration_reassign_task',
  'orchestration_complete_human_task',
  'orchestration_create_schedule',
  'orchestration_update_schedule',
  'orchestration_debug_task',
  'builtin.sys-mg.mcp.orchestration.reassign-task',
  'builtin.sys-mg.mcp.orchestration.complete-human-task',
  'builtin.sys-mg.mcp.orchestration.create-schedule',
  'builtin.sys-mg.mcp.orchestration.update-schedule',
  'builtin.sys-mg.mcp.orchestration.debug-task',
  // ── 代码阅读 + 智能工程类内置工具下线（2026-11）──
  'builtin.engineering.internal.fs.repo_read',
  'builtin.engineering.internal.fs.repo_write',
  'builtin.engineering.internal.fs.docs_read',
  'builtin.engineering.internal.fs.docs.write',
  'builtin.engineering.internal.git.commit_list',
  'builtin.engineering.mcp.statistics.files-run',
  'builtin.engineering.mcp.statistics.docs-heat-run',
  'builtin.sys-mg.mcp.data-collection.get-source-config',
  'builtin.sys-mg.mcp.data-collection.write-record',
  'builtin.engineering.mcp.discussion-outline.manage',
  'builtin.sys-mg.mcp.prompt-registry.save',
  'builtin.sys-mg.mcp.prompt-registry.list',
  'builtin.sys-mg.mcp.prompt-registry.get',
  // ── 编排 + 需求工具下线（2026-11）──
  'builtin.sys-mg.mcp.orchestration.create',
  'builtin.sys-mg.mcp.orchestration.update',
  'builtin.sys-mg.mcp.orchestration.run',
  'builtin.sys-mg.mcp.orchestration.get',
  'builtin.sys-mg.mcp.orchestration.list',
  'builtin.sys-mg.mcp.orchestration.initialize',
  'builtin.sys-mg.mcp.orchestration.submit-task',
  'builtin.sys-mg.mcp.orchestration.submit-task-run-result',
  'builtin.engineering.mcp.requirement.list',
  'builtin.engineering.mcp.requirement.get',
  'builtin.engineering.mcp.requirement.create',
  'builtin.engineering.mcp.requirement.update-status',
  'builtin.engineering.mcp.requirement.update',
  'builtin.engineering.mcp.requirement.sync-github',
  // ── composio 工具下线（迁 MCP，REQ-0182；代码暂时保留）──
  'composio.communication.gmail.send',
  'composio.communication.slack.send',
  'composio.data-gathering.web.search',
];

const toolSchema = new Schema(
  {
    id: String,
    canonicalId: String,
    provider: String,
    toolkitId: String,
    namespace: String,
    resource: String,
    action: String,
    name: String,
    description: String,
    prompt: String,
    type: String,
    category: String,
    capabilitySet: [String],
    tags: [String],
    status: String,
    deprecated: Boolean,
    replacedBy: String,
    aliases: [String],
    enabled: Boolean,
    config: Object,
    inputSchema: Object,
    outputSchema: Object,
    requiredPermissions: [Object],
    tokenCost: Number,
    executionTime: Number,
    implementation: Object,
  },
  { collection: 'agent_tools', strict: false, timestamps: true },
);

const toolkitSchema = new Schema(
  {
    id: String,
    provider: String,
    namespace: String,
    name: String,
    description: String,
    version: String,
    authStrategy: String,
    status: String,
    metadata: Object,
  },
  { collection: 'agent_toolkits', strict: false, timestamps: true },
);

const ToolModel = mongoose.model('BuiltinToolSeedTool', toolSchema);
const ToolkitModel = mongoose.model('BuiltinToolSeedToolkit', toolkitSchema);

function parseToolIdentity(toolId: string): ParsedToolIdentity {
  const parts = String(toolId || '')
    .split('.')
    .filter(Boolean);
  if (!parts.length) {
    return {
      provider: 'builtin',
      namespace: 'other',
      toolkit: 'generic',
      toolkitId: 'builtin.other.generic',
      resource: 'generic',
      action: 'execute',
    };
  }

  const provider = parts[0] === 'composio' ? 'composio' : 'builtin';
  const namespace = parts[1] || 'other';
  const toolkit = parts[2] || 'generic';
  const action = parts.slice(3).join('.') || 'execute';
  return {
    provider,
    namespace,
    toolkit,
    toolkitId: `${provider}.${namespace}.${toolkit}`,
    resource: toolkit,
    action,
  };
}

function inferResourceAndAction(toolId: string): {
  resource: string;
  action: string;
} {
  const parsed = parseToolIdentity(toolId);
  return { resource: parsed.resource, action: parsed.action };
}

function inferToolkitFromToolId(toolId: string): string {
  return parseToolIdentity(toolId).toolkit;
}

function getToolkitDisplayName(toolkit: string): string {
  if (toolkit === 'rd-related') return 'RD Toolkit';
  return toolkit
    .split('-')
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ');
}

function inferToolkitAuthStrategy(
  provider: string,
  namespace: string,
  toolkit?: string,
): 'oauth2' | 'apiKey' | 'none' {
  if (
    provider === 'composio' &&
    ['gmail', 'slack', 'github'].includes(toolkit || namespace)
  ) {
    return 'oauth2';
  }
  if (provider === 'builtin') return 'none';
  return 'apiKey';
}

function buildBuiltinToolMetadata(toolData: BuiltinTool) {
  const canonicalId = toolData.id;
  const identity = parseToolIdentity(canonicalId);
  const provider = identity.provider;
  const namespace = identity.namespace;
  const { resource, action } = inferResourceAndAction(canonicalId);
  return {
    canonicalId,
    provider,
    toolkitId: identity.toolkitId,
    namespace,
    resource,
    action,
    capabilitySet: [toolData.category.toLowerCase().replace(/\s+/g, '_')],
    tags: [namespace, provider, identity.toolkit],
    status: 'active' as const,
    deprecated: false,
    aliases: canonicalId === toolData.id ? [] : [toolData.id],
    inputSchema: toolData.implementation?.parameters || {},
    outputSchema: {},
  };
}

async function upsertToolkit(toolkitData: {
  id: string;
  provider: string;
  namespace: string;
  toolkit?: string;
  name: string;
  description?: string;
}): Promise<void> {
  await ToolkitModel.updateOne(
    { id: toolkitData.id },
    {
      $set: {
        provider: toolkitData.provider,
        namespace: toolkitData.namespace,
        name: toolkitData.name,
        description: toolkitData.description || '',
        version: 'v1',
        status: 'active',
        authStrategy: inferToolkitAuthStrategy(
          toolkitData.provider,
          toolkitData.namespace,
          toolkitData.toolkit,
        ),
        metadata: {
          source: 'tool-registry',
          toolkit: toolkitData.toolkit || '',
        },
      },
      $setOnInsert: {
        id: toolkitData.id,
      },
    },
    { upsert: true },
  ).exec();
}

async function alignStoredToolMetadata(dryRun: boolean): Promise<number> {
  const tools = await ToolModel.find()
    .select({
      id: 1,
      canonicalId: 1,
      provider: 1,
      namespace: 1,
      toolkitId: 1,
      resource: 1,
      action: 1,
    })
    .lean()
    .exec();

  let updated = 0;
  for (const tool of tools as any[]) {
    const toolId = String(tool.canonicalId || tool.id || '').trim();
    if (!toolId) continue;
    const identity = parseToolIdentity(toolId);
    const update: Record<string, unknown> = {};
    if (String(tool.provider || '') !== identity.provider) update.provider = identity.provider;
    if (String(tool.namespace || '') !== identity.namespace) update.namespace = identity.namespace;
    if (String(tool.toolkitId || '') !== identity.toolkitId) update.toolkitId = identity.toolkitId;
    if (String(tool.resource || '') !== identity.resource) update.resource = identity.resource;
    if (String(tool.action || '') !== identity.action) update.action = identity.action;
    if (!Object.keys(update).length) continue;
    updated += 1;
    if (!dryRun) {
      await ToolModel.updateOne({ _id: tool._id }, { $set: update }).exec();
    }
  }

  return updated;
}

/**
 * 回填 `builtinForAllBots`（仅字段缺失的历史数据，一次性）：
 * 内置工具按 catalog 初始值 / 旧 `authFree` 判定，其余置 false。
 * 字段已存在（含工具管理页勾选结果）一律不覆盖。
 */
async function backfillBuiltinForAllBots(dryRun: boolean): Promise<number> {
  const missingDocs = await ToolModel.find({
    builtinForAllBots: { $exists: false },
  })
    .select({ id: 1, authFree: 1 })
    .lean()
    .exec();

  let updated = 0;
  for (const tool of missingDocs as any[]) {
    const toolId = String(tool?.id || '').trim();
    if (!toolId) continue;
    const value =
      INITIAL_BUILTIN_FOR_ALL_BOTS_TOOL_IDS.has(toolId) || tool?.authFree === true;
    updated += 1;
    if (!dryRun) {
      await ToolModel.updateOne(
        { _id: tool._id },
        { $set: { builtinForAllBots: value } },
      ).exec();
    }
  }

  return updated;
}

async function syncToolkitsFromTools(
  mode: SeedMode,
  dryRun: boolean,
): Promise<{ toolkitsTouched: number; deprecatedInSync: number }> {
  const tools = await ToolModel.find({ enabled: { $ne: false } })
    .select({ id: 1, canonicalId: 1 })
    .lean()
    .exec();

  const toolkitMap = new Map<
    string,
    {
      id: string;
      provider: string;
      namespace: string;
      toolkit: string;
    }
  >();

  for (const tool of tools as any[]) {
    const toolId = String(tool.canonicalId || tool.id || '').trim();
    const identity = parseToolIdentity(toolId);
    if (!identity.toolkitId || !identity.provider || !identity.namespace) continue;
    toolkitMap.set(identity.toolkitId, {
      id: identity.toolkitId,
      provider: identity.provider,
      namespace: identity.namespace,
      toolkit: identity.toolkit,
    });
  }

  for (const toolkit of toolkitMap.values()) {
    if (dryRun) continue;
    await upsertToolkit({
      id: toolkit.id,
      provider: toolkit.provider,
      namespace: toolkit.namespace,
      toolkit: toolkit.toolkit,
      name: getToolkitDisplayName(toolkit.toolkit),
      description: `Toolkit for ${toolkit.namespace}/${toolkit.toolkit} (${toolkit.provider})`,
    });
  }

  let deprecatedInSync = 0;
  if (mode === 'sync') {
    const activeToolkitIds = Array.from(toolkitMap.keys());
    const staleQuery = activeToolkitIds.length
      ? { id: { $nin: activeToolkitIds } }
      : {};

    if (dryRun) {
      deprecatedInSync = await ToolkitModel.countDocuments(staleQuery).exec();
    } else {
      const result = await ToolkitModel.updateMany(staleQuery, {
        $set: { status: 'deprecated' },
      }).exec();
      deprecatedInSync = Number(result.modifiedCount || 0);
    }
  }

  return {
    toolkitsTouched: toolkitMap.size,
    deprecatedInSync,
  };
}

function parseArgs(argv: string[]): { mode: SeedMode; dryRun: boolean } {
  const modeArg = argv.find((arg) => arg.startsWith('--mode='));
  const modeRaw = modeArg
    ? modeArg.replace('--mode=', '').trim().toLowerCase()
    : 'sync';
  if (modeRaw && !['sync', 'append', 'rebuild'].includes(modeRaw)) {
    throw new Error(`Unsupported seed mode: ${modeRaw}`);
  }
  const mode: SeedMode =
    modeRaw === 'append' || modeRaw === 'rebuild' ? modeRaw : 'sync';
  return {
    mode,
    dryRun: argv.includes('--dry-run'),
  };
}

export async function seedBuiltinTools(
  mode: SeedMode = 'sync',
  options?: { dryRun?: boolean },
): Promise<{
  mode: SeedMode;
  dryRun: boolean;
  created: number;
  updated: number;
  skipped: number;
  metadataAligned: number;
  builtinForAllBotsBackfilled: number;
  toolkitsTouched: number;
}> {
  bootstrapEnv();
  const requestedMode = mode;
  const dryRun = options?.dryRun === true;
  await mongoose.connect(getMongoUri());

  let created = 0;
  let updated = 0;
  let skipped = 0;

  try {
    // rebuild：清空 agent_tools + agent_toolkits 后按 sync 重新导入（REQ-0178）。
    if (mode === 'rebuild') {
      if (dryRun) {
        const toolCount = await ToolModel.countDocuments({}).exec();
        const toolkitCount = await ToolkitModel.countDocuments({}).exec();
        console.log(
          `[seed:builtin-tools] dry-run rebuild: will clear tools=${toolCount} toolkits=${toolkitCount}`,
        );
      } else {
        await ToolModel.deleteMany({}).exec();
        await ToolkitModel.deleteMany({}).exec();
        console.log(
          '[seed:builtin-tools] rebuild: cleared agent_tools + agent_toolkits',
        );
      }
      mode = 'sync';
    }

    if (mode === 'sync') {
      if (dryRun) {
        const deprecatedCount = await ToolModel.countDocuments({
          id: { $in: TOOL_IDS_TO_PURGE_ON_SYNC },
        }).exec();
        console.log(
          `[seed:builtin-tools] dry-run stale tools: deprecated=${deprecatedCount}`,
        );
      } else {
        await ToolModel.deleteMany({ id: { $in: TOOL_IDS_TO_PURGE_ON_SYNC } }).exec();
      }
    }

    for (const toolData of BUILTIN_TOOLS) {
      const metadata = buildBuiltinToolMetadata(toolData);
      const existingTool = await ToolModel.findOne({ id: toolData.id }).exec();

      if (!existingTool) {
        created += 1;
        if (!dryRun) {
          await new ToolModel({
            ...toolData,
            ...metadata,
            enabled: true,
          }).save();
          await upsertToolkit({
            id: metadata.toolkitId,
            provider: metadata.provider,
            namespace: metadata.namespace,
            toolkit: inferToolkitFromToolId(metadata.canonicalId),
            name: getToolkitDisplayName(
              inferToolkitFromToolId(metadata.canonicalId),
            ),
            description: `Toolkit for ${metadata.namespace}/${inferToolkitFromToolId(
              metadata.canonicalId,
            )} (${metadata.provider})`,
          });
        }
        continue;
      }

      if (mode === 'append') {
        skipped += 1;
        continue;
      }

      updated += 1;
      if (!dryRun) {
        await ToolModel.updateOne(
          { id: toolData.id },
          {
            $set: {
              ...metadata,
              name: toolData.name,
              description: toolData.description,
              prompt: toolData.prompt,
              type: toolData.type,
              category: toolData.category,
              requiredPermissions: toolData.requiredPermissions,
              tokenCost: toolData.tokenCost,
              implementation: toolData.implementation,
              enabled: true,
            },
          },
        ).exec();

        await upsertToolkit({
          id: metadata.toolkitId,
          provider: metadata.provider,
          namespace: metadata.namespace,
          toolkit: inferToolkitFromToolId(metadata.canonicalId),
          name: getToolkitDisplayName(inferToolkitFromToolId(metadata.canonicalId)),
          description: `Toolkit for ${metadata.namespace}/${inferToolkitFromToolId(
            metadata.canonicalId,
          )} (${metadata.provider})`,
        });
      }
    }

    const metadataAligned =
      mode === 'sync' ? await alignStoredToolMetadata(dryRun) : 0;
    const builtinForAllBotsBackfilled =
      mode === 'sync' ? await backfillBuiltinForAllBots(dryRun) : 0;
    const toolkitSync = await syncToolkitsFromTools(mode, dryRun);

    const implementedToolIds = new Set(IMPLEMENTED_TOOL_IDS);
    const missingImplementations = BUILTIN_TOOLS.map((tool) => tool.id).filter(
      (toolId) => !implementedToolIds.has(toolId),
    );
    if (missingImplementations.length) {
      console.error(
        `[seed:builtin-tools] missing implementation: ${missingImplementations.join(', ')}`,
      );
    }

    const persistedBuiltIns = await ToolModel.find({
      'implementation.type': 'built_in',
    })
      .select({ id: 1, _id: 0 })
      .lean()
      .exec();
    const unresolvedPersisted = persistedBuiltIns
      .map((tool) => String((tool as any).id || '').trim())
      .filter(Boolean)
      .filter((toolId) => !implementedToolIds.has(toolId));
    if (unresolvedPersisted.length) {
      console.warn(
        `[seed:builtin-tools] persisted built-in without implementation: ${unresolvedPersisted.join(', ')}`,
      );
    }

    return {
      mode: requestedMode,
      dryRun,
      created,
      updated,
      skipped,
      metadataAligned,
      builtinForAllBotsBackfilled,
      toolkitsTouched: toolkitSync.toolkitsTouched,
    };
  } finally {
    await mongoose.disconnect();
  }
}

async function run(): Promise<void> {
  const { mode, dryRun } = parseArgs(process.argv.slice(2));
  const result = await seedBuiltinTools(mode, { dryRun });
  console.log(
    `[seed:builtin-tools] mode=${result.mode} dryRun=${result.dryRun} created=${result.created} updated=${result.updated} skipped=${result.skipped} metadataAligned=${result.metadataAligned} builtinForAllBotsBackfilled=${result.builtinForAllBotsBackfilled} toolkits=${result.toolkitsTouched}`,
  );
}

if (require.main === module) {
  run().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[seed:builtin-tools] failed: ${message}`);
    process.exit(1);
  });
}
