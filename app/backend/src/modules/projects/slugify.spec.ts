import { slugifyName } from './projects.service';

describe('slugifyName', () => {
  it('lowercases and hyphenates spaces and special characters', () => {
    expect(slugifyName('Life Script')).toBe('life-script');
    expect(slugifyName('  My Project!  ')).toBe('my-project');
  });

  it('preserves underscores and collapses runs', () => {
    expect(slugifyName('life_script')).toBe('life_script');
    expect(slugifyName('a--b')).toBe('a-b');
  });

  it('returns an empty string for non-ASCII names', () => {
    expect(slugifyName('八字分析预测')).toBe('');
  });

  it('trims leading and trailing hyphens', () => {
    expect(slugifyName('-hello-world-')).toBe('hello-world');
  });
});
