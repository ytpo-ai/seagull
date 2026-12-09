import { SkillDocLoaderService, buildSkillSeedDoc } from './skill-doc-loader.service';

declare const describe: any;
declare const it: any;
declare const expect: any;

describe('SkillDocLoaderService', () => {
  const service = new SkillDocLoaderService();

  describe('parseContent', () => {
    it('parses frontmatter + body and drops system properties/flags', () => {
      const raw = [
        '---',
        'name: Test Skill',
        'description: desc',
        'category: general',
        'tags:',
        '  - a',
        '  - b',
        'status: active',
        'deployToExecutor: true',
        '---',
        '',
        '# body',
      ].join('\n');

      const result = service.parseContent(raw);

      expect(result.name).toBe('Test Skill');
      expect(result.description).toBe('desc');
      expect(result.tags).toEqual(['a', 'b']);
      expect(result.content).toBe('# body');
      expect(result.sourceHash).toMatch(/^[a-f0-9]{64}$/);
      expect(result.raw).toBe(raw);
      expect(result).not.toHaveProperty('status');
      expect(result).not.toHaveProperty('projectId');
      expect(result).not.toHaveProperty('deployToExecutor');
      expect(result).not.toHaveProperty('builtinForAllBots');
      expect(result).not.toHaveProperty('perBotIdentity');
    });

    it('strips system flags out of metadata', () => {
      const raw = [
        '---',
        'name: RD Worker',
        'description: desc',
        'metadata:',
        '  author: test',
        '  deployToExecutor: true',
        '  builtinForAllBots: true',
        '---',
        '',
        '# body',
      ].join('\n');

      const result = service.parseContent(raw);

      expect(result.metadata).toEqual({ author: 'test' });
      expect(result).not.toHaveProperty('deployToExecutor');
    });

    it('folds non-standard top-level frontmatter fields into metadata', () => {
      const raw = ['---', 'name: Test', 'description: desc', 'customField: hello', '---', '', '# body'].join('\n');

      const result = service.parseContent(raw);
      expect(result.metadata).toEqual({ customField: 'hello' });
    });
  });

  describe('buildSkillSeedDoc', () => {
    it('maps metadata-derived flags to DB fields and defaults status, no projectId/activationTags', () => {
      const doc = buildSkillSeedDoc({
        filePath: '/x.md',
        slug: 'rd-worker',
        name: 'RD Worker',
        description: 'desc',
        contentType: 'text/markdown',
        contentSize: 5,
        metadata: { author: 'test' },
        builtinForAllBots: false,
        deployToExecutor: true,
        perBotIdentity: false,
      });

      expect(doc.deployToExecutor).toBe(true);
      expect(doc.builtinForAllBots).toBe(false);
      expect(doc.perBotIdentity).toBe(false);
      expect(doc.status).toBe('active');
      expect(doc).not.toHaveProperty('projectId');
      expect(doc).not.toHaveProperty('activationTags');
    });
  });
});
