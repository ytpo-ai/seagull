import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { SkillService } from './skill.service';
import { SkillDocLoaderService } from './skill-doc-loader.service';
import { SkillStatus } from '../../schemas/agent-skill.schema';

@Controller('skills')
export class SkillController {
  constructor(
    private readonly skillService: SkillService,
    private readonly skillDocLoaderService: SkillDocLoaderService,
  ) {}

  @Get()
  async getSkills(
    @Query('status') status?: SkillStatus,
    @Query('category') category?: string,
    @Query('projectId') projectId?: string,
    @Query('search') search?: string,
    @Query('sort') sort?: string,
    @Query('order') order?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('includeContent') includeContent?: string,
    @Query('includeMetadata') includeMetadata?: string,
  ) {
    const numericPage = page ? Number(page) : undefined;
    const numericPageSize = pageSize ? Number(pageSize) : undefined;
    const shouldUsePaged = Boolean(search?.trim()) || Number.isFinite(numericPage) || Number.isFinite(numericPageSize);
    const shouldIncludeContent = includeContent === 'true' || includeContent === '1';
    const shouldIncludeMetadata = includeMetadata === 'true' || includeMetadata === '1';
    const sortFilter = sort === 'name' || sort === 'category' || sort === 'updatedAt' ? sort : undefined;
    const orderFilter = order === 'asc' ? 'asc' : 'desc';

    if (shouldUsePaged) {
      return this.skillService.getSkillsPaged({
        status,
        category,
        projectId,
        search,
        sort: sortFilter,
        order: orderFilter,
        page: numericPage,
        pageSize: numericPageSize,
      }, {
        includeContent: shouldIncludeContent,
        includeMetadata: shouldIncludeMetadata,
      });
    }

    return this.skillService.getAllSkills(
      { status, category, projectId, search, sort: sortFilter, order: orderFilter },
      { includeContent: shouldIncludeContent, includeMetadata: shouldIncludeMetadata },
    );
  }

  @Post('parse')
  async parseSkill(
    @Body()
    body: {
      content?: string;
      filePath?: string;
      url?: string;
    },
  ) {
    return this.skillDocLoaderService.parseFromSources(body);
  }

  @Post()
  async createSkill(
    @Body()
    body: {
      name: string;
      slug?: string;
      description: string;
      category?: string;
      tags?: string[];
      activationTags?: string[];
      projectId?: string;
      status?: SkillStatus;
      metadata?: Record<string, any>;
      content?: string;
      contentType?: string;
      builtinForAllBots?: boolean;
      deployToExecutor?: boolean;
      promptTemplateRef?: {
        scene?: string;
        role?: string;
      };
    },
  ) {
    return this.skillService.createSkill(body);
  }

  /** 检测 seed skill（app/data/seed/skills）新增 / 变更；必须声明在 @Get(':id') 之前，避免被动态路由截获。 */
  @Get('docs/changes')
  async detectDocChanges() {
    return this.skillService.detectSkillDocChanges();
  }

  @Get(':id/content')
  async getSkillContent(@Param('id') id: string) {
    return this.skillService.getSkillContentById(id);
  }

  @Get('agents/:agentId')
  async getAgentSkills(@Param('agentId') agentId: string) {
    return this.skillService.getAgentSkills(agentId);
  }

  @Get('skills/:skillId/agents')
  async getSkillAgents(@Param('skillId') skillId: string) {
    return this.skillService.getSkillAgents(skillId);
  }

  @Get('all-skill-agents')
  async getAllSkillAgents() {
    return this.skillService.getAllSkillAgents();
  }

  @Post('assign')
  async assignSkillToAgent(
    @Body()
    body: {
      agentId: string;
      skillId: string;
      enabled?: boolean;
    },
  ) {
    return this.skillService.assignSkillToAgent(body.agentId, body.skillId, {
      enabled: body.enabled,
    });
  }

  @Post('docs/sync')
  async syncDocs(@Body() body: { slugs?: string[] }) {
    return this.skillService.syncSkillDocsToDb({ slugs: Array.isArray(body?.slugs) ? body.slugs : undefined });
  }

  @Get(':id')
  async getSkill(
    @Param('id') id: string,
    @Query('includeContent') includeContent?: string,
    @Query('includeMetadata') includeMetadata?: string,
  ) {
    const shouldIncludeContent = includeContent === 'true' || includeContent === '1';
    const shouldIncludeMetadata = includeMetadata === 'true' || includeMetadata === '1';
    return this.skillService.getSkillById(id, {
      includeContent: shouldIncludeContent,
      includeMetadata: shouldIncludeMetadata,
    });
  }

  @Put(':id')
  async updateSkill(@Param('id') id: string, @Body() updates: Record<string, any>) {
    return this.skillService.updateSkill(id, updates);
  }

  @Delete(':id')
  async deleteSkill(@Param('id') id: string) {
    return this.skillService.deleteSkill(id);
  }
}
