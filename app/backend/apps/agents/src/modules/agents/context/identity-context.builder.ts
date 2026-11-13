import { Injectable } from '@nestjs/common';
import { AGENT_PROMPTS } from '@agent/modules/prompt-registry/agent-prompt-catalog';
import { ChatMessage } from '../../../../../../src/shared/types';
import { ContextBlockBuilder, ContextBuildInput } from './context-block-builder.interface';
import { ContextFingerprintService } from './context-fingerprint.service';
import { ContextPromptService } from './context-prompt.service';
import { PromptResolverService } from '@agent/modules/prompt-registry/prompt-resolver.service';
import { renderIdentityKernel } from './identity-kernel.renderer';

@Injectable()
export class IdentityContextBuilder implements ContextBlockBuilder {
  private static readonly MIN_SYSTEM_PROMPT_LENGTH = 5;

  readonly layer = 'identity' as const;
  readonly meta = { scope: 'run', stability: 'semi-static' } as const;

  constructor(
    private readonly contextPromptService: ContextPromptService,
    private readonly contextFingerprintService: ContextFingerprintService,
    private readonly promptResolverService: PromptResolverService,
  ) {}

  shouldInject(): boolean {
    return true;
  }

  async build(input: ContextBuildInput): Promise<ChatMessage[]> {
    const messages: ChatMessage[] = [];
    const guidelineContent = await this.contextPromptService.resolvePromptContent(AGENT_PROMPTS.agentWorkingGuideline);
    const normalizedSystemPrompt = String(input.agent.systemPrompt || '').trim();
    const systemPromptContent = normalizedSystemPrompt.length >= IdentityContextBuilder.MIN_SYSTEM_PROMPT_LENGTH
      ? normalizedSystemPrompt
      : '';
    const agentPromptTemplateRef = this.normalizePromptTemplateRef((input.agent as any).promptTemplateRef);
    const agentPromptTemplateContent = await this.resolvePromptTemplateRefContent(agentPromptTemplateRef, '');
    const identityBaseFullContent = [guidelineContent, systemPromptContent, agentPromptTemplateContent]
      .map((item) => String(item || '').trim())
      .filter(Boolean)
      .join('\n\n');
    const identityBaseSnapshot = {
      guidelineHash: this.contextFingerprintService.hashFingerprint(guidelineContent),
      systemPromptHash: this.contextFingerprintService.hashFingerprint(systemPromptContent),
      promptTemplateHash: this.contextFingerprintService.hashFingerprint(agentPromptTemplateContent),
    };
    const identityBaseContent = await this.contextFingerprintService.resolveSystemContextBlockContent({
      scope: input.contextScope,
      blockType: 'identity-base',
      fullContent: identityBaseFullContent,
      snapshot: identityBaseSnapshot,
      skipDedup: input.skipDedup,
    });
    if (identityBaseContent) {
      messages.push({
        role: 'system',
        content: guidelineContent,
        timestamp: new Date(),
        metadata: {
          promptSlug: AGENT_PROMPTS.agentWorkingGuideline.slug,
        },
      });
      if (systemPromptContent) {
        messages.push({
          role: 'system',
          content: systemPromptContent,
          timestamp: new Date(),
        });
      }
      if (agentPromptTemplateContent) {
        messages.push({
          role: 'system',
          content: agentPromptTemplateContent,
          timestamp: new Date(),
        });
      }
    }

    // G0-①：接通「紧凑身份内核」注入。identity memo 全文与 systemPrompt / guideline / toolset 重复，
    // 因此只渲染去重后的紧凑内核（我是谁/角色/能力域/工作风格，≤400 tok，带 kernelVersion），
    // 并以独立 blockType 走 fingerprint 增量（kernelVersion 不变则复用 session 缓存，变化则重建）。
    const identityKernel = renderIdentityKernel(input.identityMemos);
    if (identityKernel) {
      const kernelSnapshot = {
        version: identityKernel.version,
        contentHash: this.contextFingerprintService.hashFingerprint(identityKernel.content),
      };
      const kernelContent = await this.contextFingerprintService.resolveSystemContextBlockContent({
        scope: input.contextScope,
        blockType: 'identity-kernel',
        fullContent: identityKernel.content,
        snapshot: kernelSnapshot,
        skipDedup: input.skipDedup,
      });
      if (kernelContent) {
        messages.push({
          role: 'system',
          content: kernelContent,
          timestamp: new Date(),
        });
      }
    }

    return messages;
  }

  private normalizePromptTemplateRef(input: unknown): { scene: string; role: string } | null {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return null;
    }
    const scene = String((input as any).scene || '').trim();
    const role = String((input as any).role || '').trim();
    if (!scene || !role) {
      return null;
    }
    return { scene, role };
  }

  private async resolvePromptTemplateRefContent(
    ref: { scene: string; role: string } | null,
    defaultContent: string,
  ): Promise<string> {
    if (!ref) {
      return defaultContent;
    }

    try {
      const resolved = await this.promptResolverService.resolve({
        scene: ref.scene,
        role: ref.role,
        defaultContent,
      });
      return String(resolved.content || '').trim();
    } catch {
      return defaultContent;
    }
  }
}
