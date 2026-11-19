import { Injectable } from '@nestjs/common';
import { Task } from '../../../../../../src/shared/types';
import { AgentContext, EnabledAgentSkillContext } from '../agent.types';

type ActivationRule = 'must' | 'no' | 'enable';

interface LeveledActivationTag {
  level: number;
  label: string;
  rule: ActivationRule;
}

@Injectable()
export class ContextStrategyService {
  /**
   * 解析 skill.tags 中的激活标签，格式：`{level}:{label}:{rule}`
   *
   * 示例:
   *   "1:rock:must" → { level: 1, label: 'rock', rule: 'must' }
   *   "2:executor:enable" → { level: 2, label: 'executor', rule: 'enable' }
   */
  parseLeveledActivationTags(tags: string[]): LeveledActivationTag[] {
    const validRules = new Set<ActivationRule>(['must', 'no', 'enable']);

    return (tags || [])
      .map((tag) => {
        const normalized = String(tag || '').trim();
        if (!normalized) return null;

        const parts = normalized.split(':');
        if (parts.length !== 3) return null;

        const [rawLevel, rawLabel, rawRule] = parts;
        const level = Number(rawLevel);
        if (!Number.isInteger(level) || level < 1) return null;

        const label = String(rawLabel || '').trim();
        if (!label) return null;

        const rule = String(rawRule || '').trim() as ActivationRule;
        if (!validRules.has(rule)) return null;

        return { level, label, rule };
      })
      .filter((item): item is LeveledActivationTag => Boolean(item));
  }

  /**
   * 按 level 从低到高逐层求值。
   *
   * 同一 level 内：
   *   1. 先检查 no 规则 — 任一 label 命中 contextTags → 本层不通过，整体禁用
   *   2. 再检查 must 规则 — 任一 label 不在 contextTags → 本层不通过
   *   3. enable 规则仅作为 hint，不阻断
   *
   * 全部 level 通过 → active=true
   */
  evaluateLeveledActivationTags(
    activationTags: LeveledActivationTag[],
    contextTags: string[],
  ): { active: boolean; reason: string } {
    const contextSet = new Set((contextTags || []).map((t) => t.toLowerCase()));

    // 按 level 分组
    const byLevel = new Map<number, LeveledActivationTag[]>();
    for (const tag of activationTags) {
      const list = byLevel.get(tag.level) || [];
      list.push(tag);
      byLevel.set(tag.level, list);
    }

    // 按 level 从低到高排序
    const sortedLevels = [...byLevel.keys()].sort((a, b) => a - b);

    const enableHints: string[] = [];

    for (const level of sortedLevels) {
      const levelTags = byLevel.get(level)!;

      // 1. 检查 no 规则
      for (const tag of levelTags) {
        if (tag.rule !== 'no') continue;
        if (contextSet.has(tag.label.toLowerCase())) {
          return {
            active: false,
            reason: `level=${level} no rule matched: label="${tag.label}"`,
          };
        }
      }

      // 2. 检查 must 规则
      for (const tag of levelTags) {
        if (tag.rule !== 'must') continue;
        if (!contextSet.has(tag.label.toLowerCase())) {
          return {
            active: false,
            reason: `level=${level} must rule failed: label="${tag.label}" not in context`,
          };
        }
      }

      // 3. 收集 enable hints
      for (const tag of levelTags) {
        if (tag.rule !== 'enable') continue;
        if (contextSet.has(tag.label.toLowerCase())) {
          enableHints.push(`level=${level}:${tag.label}`);
        }
      }
    }

    return {
      active: true,
      reason: enableHints.length > 0 ? `enable hints: ${enableHints.join(', ')}` : 'all levels passed',
    };
  }

  /**
   * 判断是否激活 skill 的 content 正文注入到 system prompt。
   *
   * 两种激活方式（优先级从高到低）：
   *   1. precise 模式：skillActivation.skillIds 白名单精确匹配
   *   2. tags 模式：  按 `{level}:{label}:{rule}` 标签逐层匹配
   *
   * 无 skillActivation 或未知 mode 时，默认全部激活（向后兼容）。
   */
  shouldActivateSkillContent(
    skill: EnabledAgentSkillContext,
    task: Task,
    context?: AgentContext,
  ): boolean {
    const collaborationCtx = (context?.collaborationContext || {}) as Record<string, any>;
    const skillActivation = collaborationCtx.skillActivation as
      | { mode?: string; skillIds?: string[]; tags?: string[] }
      | undefined;

    if (!skillActivation) {
      // 无 skillActivation → 全部激活（向后兼容）
      return true;
    }

    if (skillActivation.mode === 'precise') {
      const ids = Array.isArray(skillActivation.skillIds) ? skillActivation.skillIds : [];
      return ids.includes(skill.id);
    }

    if (skillActivation.mode === 'tags') {
      const contextTags = Array.isArray(skillActivation.tags) ? skillActivation.tags : [];
      if (contextTags.length === 0) {
        // 未传 tags → 全部激活
        return true;
      }
      const activationTags = this.parseLeveledActivationTags(skill.tags || []);
      if (activationTags.length === 0) {
        // skill 无 activation tags → 不激活
        return false;
      }
      return this.evaluateLeveledActivationTags(activationTags, contextTags).active;
    }

    // 未知 mode → 全部激活（向后兼容）
    return true;
  }

  buildToolPromptMessages(
    assignedTools: Array<{
      id?: string;
      canonicalId?: string;
      prompt?: string;
    }>,
  ): string[] {
    const seen = new Set<string>();
    return assignedTools
      .map((tool) => {
        const toolId = String(tool.canonicalId || tool.id || '').trim();
        const prompt = String(tool.prompt || '').trim();
        return { toolId, prompt };
      })
      .filter((item) => item.toolId && item.prompt)
      .sort((a, b) => a.toolId.localeCompare(b.toolId))
      .map((item) => `Tool Use Strategy（${item.toolId}）:\n${item.prompt}`)
      .filter((message) => {
        if (seen.has(message)) return false;
        seen.add(message);
        return true;
      });
  }
}