import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import { lookup } from 'dns/promises';
import { promises as fs } from 'fs';
import { existsSync } from 'fs';
import * as path from 'path';

export interface LoadedSkillDoc {
  filePath: string;
  slug?: string;
  name?: string;
  description?: string;
  category?: string;
  /** 普通标签（不含激活标签，激活标签独立成 activationTags DB 字段、不进 md frontmatter）。 */
  tags?: string[];
  metadata?: Record<string, any>;
  content?: string;
  contentType: string;
  contentHash?: string;
  contentSize: number;
  /** 全员 bot 默认内置（从 metadata 读取并剥离；seed 首次 insert 时作为 DB 初始值）。 */
  builtinForAllBots?: boolean;
  /** 部署到执行 Agent（从 metadata 读取并剥离；seed 首次 insert 时作为 DB 初始值）。 */
  deployToExecutor?: boolean;
  /** 每 bot 身份模板（从 metadata 读取并剥离）：部署时按 bot 数据渲染成 `bot-{no}`。 */
  perBotIdentity?: boolean;
}

/** seed skill slug 归一（与 SkillService.normalizeSlug 口径一致，非法返回空串）。 */
export function normalizeSkillSeedSlug(value?: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

/**
 * 把已解析的 skill 文档映射为 agent_skills 写入字段（service 与 bootstrap 脚本共用，避免两套映射漂移）。
 */
export function buildSkillSeedDoc(doc: LoadedSkillDoc): Record<string, unknown> {
  const now = new Date();
  const content = doc.content;
  return {
    slug: normalizeSkillSeedSlug(doc.slug || doc.name),
    name: String(doc.name || '').trim(),
    description: String(doc.description || '').trim(),
    category: String(doc.category || '').trim() || 'general',
    tags: Array.from(
      new Set((doc.tags || []).map((tag) => String(tag || '').trim()).filter(Boolean)),
    ),
    status: 'active',
    metadata: doc.metadata || {},
    metadataUpdatedAt: now,
    content,
    contentType: doc.contentType || 'text/markdown',
    contentHash: doc.contentHash,
    contentSize: doc.contentSize || 0,
    ...(content ? { contentUpdatedAt: now } : {}),
    updatedAt: now,
    builtinForAllBots: doc.builtinForAllBots === true,
    deployToExecutor: doc.deployToExecutor === true,
    perBotIdentity: doc.perBotIdentity === true,
  };
}

export interface ParsedSkillContent {
  slug?: string;
  name?: string;
  description?: string;
  category?: string;
  tags?: string[];
  metadata?: Record<string, any>;
  content?: string;
  contentType: string;
  contentHash?: string;
  contentSize: number;
  /** 导入源内容的 sha256（文件内容 / url 响应体 / 模板 content），供后续「检测更新」对比 */
  sourceHash: string;
  /** 原始完整 md（frontmatter + 正文），供编辑页展示/回写 */
  raw: string;
}

@Injectable()
export class SkillDocLoaderService {
  private readonly logger = new Logger(SkillDocLoaderService.name);

  private resolveWorkspaceRoot(): string {
    const cwd = process.cwd();
    const candidates = [cwd, path.resolve(cwd, '..'), path.resolve(cwd, '../..')];
    for (const candidate of candidates) {
      const docsPath = path.join(candidate, 'docs');
      if (existsSync(docsPath)) {
        return candidate;
      }
    }
    return cwd;
  }

  /** 仓库根目录（供 service 计算变更文件相对路径）。 */
  getWorkspaceRootPath(): string {
    return this.resolveWorkspaceRoot();
  }

  /**
   * seed skill 扫描目录。优先级：SKILL_DOCS_DIR → <repo>/app/data/seed/skills → <cwd>/app/data/seed/skills
   * → <repo>/data/seed/skills；不再默认扫描 docs/skill（那里的 md 只作文档）。
   */
  private resolveSkillDocsDir(): string {
    const root = this.resolveWorkspaceRoot();
    const cwd = process.cwd();
    const configuredDir = process.env.SKILL_DOCS_DIR?.trim();
    if (configuredDir) {
      return path.resolve(path.isAbsolute(configuredDir) ? configuredDir : path.join(root, configuredDir));
    }

    const candidates = [
      path.join(root, 'app', 'data', 'seed', 'skills'),
      path.join(cwd, 'app', 'data', 'seed', 'skills'),
      path.join(root, 'data', 'seed', 'skills'),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate;
    }
    return candidates[0];
  }

  async loadDocs(): Promise<LoadedSkillDoc[]> {
    const docsDir = this.resolveSkillDocsDir();
    if (!existsSync(docsDir)) {
      this.logger.warn(`Skill docs directory does not exist: ${docsDir}`);
      return [];
    }
    const entries = await fs.readdir(docsDir, { withFileTypes: true });
    const markdownFiles = entries
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
      .map((entry) => path.join(docsDir, entry.name))
      .sort((left, right) => left.localeCompare(right));
    const loaded: LoadedSkillDoc[] = [];

    for (const filePath of markdownFiles) {
      const parsed = await this.parseSkillDoc(filePath);
      if (parsed) {
        loaded.push(parsed);
      }
    }

    return loaded;
  }

  /** 解析单段 skill 文档内容（供 /skills/parse 复用），返回文档字段 + sourceHash + raw（不含系统属性/flags）。 */
  parseContent(raw: string): ParsedSkillContent {
    const { frontmatter, content } = this.splitFrontmatter(raw);
    const sourceHash = createHash('sha256').update(raw).digest('hex');
    const doc = this.toLoadedSkillDoc('', frontmatter, content);
    return {
      slug: doc.slug,
      name: doc.name,
      description: doc.description,
      category: doc.category,
      tags: doc.tags,
      metadata: doc.metadata,
      content: doc.content,
      contentType: doc.contentType,
      contentHash: doc.contentHash,
      contentSize: doc.contentSize,
      sourceHash,
      raw,
    };
  }

  /** 三种来源（content / filePath / url）三选一解析，带安全防护。 */
  async parseFromSources(input: { content?: string; filePath?: string; url?: string }): Promise<ParsedSkillContent> {
    const provided = [input.content, input.filePath, input.url].filter(
      (value) => typeof value === 'string' && value.trim().length > 0,
    );
    if (provided.length !== 1) {
      throw new BadRequestException('Exactly one of content, filePath, url is required');
    }

    let raw: string;
    if (typeof input.content === 'string') {
      raw = input.content;
    } else if (typeof input.filePath === 'string') {
      raw = await this.readFileForParse(input.filePath.trim());
    } else {
      raw = await this.fetchUrlForParse((input.url as string).trim());
    }

    return this.parseContent(raw);
  }

  private async readFileForParse(filePath: string): Promise<string> {
    const root = this.resolveWorkspaceRoot();
    const resolved = path.resolve(root, filePath);
    const relative = path.relative(root, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new BadRequestException('filePath must be within workspace');
    }
    if (!existsSync(resolved)) {
      throw new NotFoundException(`File not found: ${filePath}`);
    }
    return fs.readFile(resolved, 'utf8');
  }

  private async fetchUrlForParse(url: string): Promise<string> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new BadRequestException('url is invalid');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('url must be http/https');
    }
    if (this.isPrivateHost(parsed.hostname) || (await this.resolvesToPrivateIp(parsed.hostname))) {
      throw new BadRequestException('url host is not allowed');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(url, { signal: controller.signal, redirect: 'follow' });
      if (!response.ok) {
        throw new BadRequestException(`url fetch failed: ${response.status}`);
      }
      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > 1_000_000) {
        throw new BadRequestException('url content too large');
      }
      return text;
    } finally {
      clearTimeout(timeout);
    }
  }

  private isPrivateHost(hostname: string): boolean {
    const host = hostname.toLowerCase();
    if (host === 'localhost' || host === '::1' || host === '0.0.0.0') return true;
    if (/^127\./.test(host)) return true;
    if (/^10\./.test(host)) return true;
    if (/^192\.168\./.test(host)) return true;
    if (/^169\.254\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
    return false;
  }

  private async resolvesToPrivateIp(hostname: string): Promise<boolean> {
    try {
      const addresses = await lookup(hostname, { all: true });
      return addresses.some((entry) => this.isPrivateIp(entry.address));
    } catch {
      return false;
    }
  }

  private isPrivateIp(ip: string): boolean {
    const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (v4) {
      const [, a, b] = v4.map(Number);
      if (a === 10) return true;
      if (a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      return false;
    }
    const ipv6 = ip.toLowerCase();
    if (ipv6 === '::1' || ipv6 === '::') return true;
    if (ipv6.startsWith('fc') || ipv6.startsWith('fd') || ipv6.startsWith('fe80')) return true;
    return false;
  }

  private async parseSkillDoc(filePath: string): Promise<LoadedSkillDoc | null> {
    try {
      const raw = await fs.readFile(filePath, 'utf8');
      const { frontmatter, content } = this.splitFrontmatter(raw);
      const doc = this.toLoadedSkillDoc(filePath, frontmatter, content);
      return doc;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Failed to parse skill doc ${filePath}: ${message}`);
      return null;
    }
  }

  private splitFrontmatter(raw: string): { frontmatter: Record<string, any>; content: string } {
    const normalized = raw.replace(/\r\n/g, '\n');
    const lines = normalized.split('\n');
    if (lines[0]?.trim() !== '---') {
      return { frontmatter: {}, content: normalized.trim() };
    }

    let closingIndex = -1;
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === '---') {
        closingIndex = i;
        break;
      }
    }
    if (closingIndex < 0) {
      return { frontmatter: {}, content: normalized.trim() };
    }

    const frontmatterLines = lines.slice(1, closingIndex);
    const contentLines = lines.slice(closingIndex + 1);
    return {
      frontmatter: this.parseYamlLike(frontmatterLines),
      content: contentLines.join('\n').trim(),
    };
  }

  private parseYamlLike(lines: string[]): Record<string, any> {
    const normalized = lines.map((line) => line.replace(/\t/g, '  '));
    const { value } = this.parseBlock(normalized, 0, 0);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value;
    }
    return {};
  }

  private parseBlock(lines: string[], start: number, indent: number): { value: any; nextIndex: number } {
    let index = start;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim() || line.trimStart().startsWith('#')) {
        index += 1;
        continue;
      }
      const lineIndent = this.countIndent(line);
      if (lineIndent < indent) {
        return { value: {}, nextIndex: index };
      }
      if (line.trimStart().startsWith('- ')) {
        return this.parseArray(lines, index, indent);
      }
      return this.parseObject(lines, index, indent);
    }
    return { value: {}, nextIndex: index };
  }

  private parseObject(lines: string[], start: number, indent: number): { value: Record<string, any>; nextIndex: number } {
    const result: Record<string, any> = {};
    let index = start;

    while (index < lines.length) {
      const line = lines[index];
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        index += 1;
        continue;
      }
      const lineIndent = this.countIndent(line);
      if (lineIndent < indent) break;
      if (lineIndent > indent) {
        index += 1;
        continue;
      }
      if (trimmed.startsWith('- ')) break;

      const separator = trimmed.indexOf(':');
      if (separator <= 0) {
        index += 1;
        continue;
      }
      const key = trimmed.slice(0, separator).trim();
      const rest = trimmed.slice(separator + 1).trim();
      if (!rest) {
        const nested = this.parseBlock(lines, index + 1, indent + 2);
        result[key] = nested.value;
        index = nested.nextIndex;
        continue;
      }
      result[key] = this.parseScalar(rest);
      index += 1;
    }

    return { value: result, nextIndex: index };
  }

  private parseArray(lines: string[], start: number, indent: number): { value: any[]; nextIndex: number } {
    const result: any[] = [];
    let index = start;

    while (index < lines.length) {
      const line = lines[index];
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        index += 1;
        continue;
      }
      const lineIndent = this.countIndent(line);
      if (lineIndent < indent) break;
      if (lineIndent > indent) {
        index += 1;
        continue;
      }
      if (!trimmed.startsWith('- ')) break;

      const rest = trimmed.slice(2).trim();
      if (!rest) {
        const nested = this.parseBlock(lines, index + 1, indent + 2);
        result.push(nested.value);
        index = nested.nextIndex;
        continue;
      }

      // YAML spec: inline key-value in array requires ": " (colon + space).
      // Plain colons without trailing space (e.g. "domainType:development:must")
      // must be preserved as scalar strings.
      const inlineSeparator = rest.indexOf(': ');
      if (inlineSeparator > 0) {
        const key = rest.slice(0, inlineSeparator).trim();
        const valuePart = rest.slice(inlineSeparator + 2).trim();
        const item: Record<string, any> = {};
        if (valuePart) {
          item[key] = this.parseScalar(valuePart);
          const tail = this.parseObject(lines, index + 1, indent + 2);
          result.push({ ...item, ...tail.value });
          index = tail.nextIndex;
          continue;
        }
        const nested = this.parseBlock(lines, index + 1, indent + 2);
        item[key] = nested.value;
        result.push(item);
        index = nested.nextIndex;
        continue;
      }

      result.push(this.parseScalar(rest));
      index += 1;
    }

    return { value: result, nextIndex: index };
  }

  private parseScalar(value: string): any {
    const normalized = value.trim();
    if (!normalized.length) return '';

    if (
      (normalized.startsWith('"') && normalized.endsWith('"')) ||
      (normalized.startsWith("'") && normalized.endsWith("'"))
    ) {
      return normalized.slice(1, -1);
    }

    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
    if (normalized === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(normalized)) {
      return Number(normalized);
    }

    return normalized;
  }

  private countIndent(line: string): number {
    const match = line.match(/^\s*/);
    return match ? match[0].length : 0;
  }

  private toLoadedSkillDoc(filePath: string, frontmatter: Record<string, any>, content: string): LoadedSkillDoc {
    const contentHash = content ? createHash('sha256').update(content).digest('hex') : undefined;
    const rawMetadata = frontmatter.metadata && typeof frontmatter.metadata === 'object'
      ? { ...(frontmatter.metadata as Record<string, any>) }
      : {};

    // 非标准 frontmatter 顶层字段折叠进 metadata（系统属性 status/projectId/flags 也一并折叠，稍后提取/剥离）。
    const metadata = { ...rawMetadata };
    const standardKeys = new Set(['slug', 'name', 'description', 'category', 'tags', 'contentType', 'metadata']);
    for (const [key, value] of Object.entries(frontmatter)) {
      if (standardKeys.has(key)) continue;
      metadata[key] = value;
    }

    // 系统属性：只从 metadata 读取并剥离，不再读顶层 frontmatter。
    const builtinForAllBots = this.normalizeBooleanFlag(metadata.builtinForAllBots);
    const deployToExecutor = this.normalizeBooleanFlag(metadata.deployToExecutor);
    const perBotIdentity = this.normalizeBooleanFlag(metadata.perBotIdentity);
    delete metadata.builtinForAllBots;
    delete metadata.deployToExecutor;
    delete metadata.perBotIdentity;
    // status/projectId/activationTags 属系统属性（右区编辑、DB 独有），不进文档 metadata。
    delete metadata.status;
    delete metadata.projectId;
    delete metadata.activationTags;

    const tags = this.normalizeStringArray(frontmatter.tags)
      || this.normalizeStringArray(rawMetadata.tags)
      || undefined;

    return {
      filePath,
      slug: this.normalizeOptionalString(frontmatter.slug),
      name: this.normalizeOptionalString(frontmatter.name),
      description: this.normalizeOptionalString(frontmatter.description),
      category: this.normalizeOptionalString(frontmatter.category),
      tags,
      metadata,
      content: content || undefined,
      contentType: this.normalizeOptionalString(frontmatter.contentType) || 'text/markdown',
      contentHash,
      contentSize: content ? Buffer.byteLength(content, 'utf8') : 0,
      builtinForAllBots,
      deployToExecutor,
      perBotIdentity,
    };
  }

  /** frontmatter 布尔归一：兼容 true/false 布尔与 "true"/"false" 字符串。 */
  private normalizeBooleanFlag(value: unknown): boolean | undefined {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
    }
    return undefined;
  }

  private normalizeOptionalString(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const normalized = value.trim();
    return normalized.length ? normalized : undefined;
  }

  private normalizeStringArray(value: unknown): string[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const normalized = value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
    return normalized.length ? Array.from(new Set(normalized)) : undefined;
  }
}
