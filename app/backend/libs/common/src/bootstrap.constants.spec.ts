import { resolveSeedUpgrade, SeedChangelogEntry, SeedUpgradeSeverity } from './bootstrap.constants';

const entry = (version: number, severity: SeedUpgradeSeverity): SeedChangelogEntry => ({
  version,
  title: `v${version}`,
  severity,
  impact: 'impact',
  changes: ['change'],
});

describe('resolveSeedUpgrade', () => {
  it('returns null when no installed version record', () => {
    expect(
      resolveSeedUpgrade({ seedManifestVersion: undefined, currentManifestVersion: 10, changelog: [entry(10, 'required')] }),
    ).toBeNull();
    expect(
      resolveSeedUpgrade({ seedManifestVersion: 0, currentManifestVersion: 10, changelog: [entry(10, 'required')] }),
    ).toBeNull();
  });

  it('returns null when installed is up-to-date', () => {
    expect(
      resolveSeedUpgrade({ seedManifestVersion: 10, currentManifestVersion: 10, changelog: [entry(10, 'required')] }),
    ).toBeNull();
  });

  it('returns null when changelog has no pending entries', () => {
    expect(resolveSeedUpgrade({ seedManifestVersion: 9, currentManifestVersion: 10, changelog: [] })).toBeNull();
  });

  it('returns pending sorted ascending with highest recommendation', () => {
    const r = resolveSeedUpgrade({
      seedManifestVersion: 8,
      currentManifestVersion: 11,
      changelog: [entry(11, 'required'), entry(9, 'optional'), entry(10, 'recommended')],
    });
    expect(r).not.toBeNull();
    expect(r!.installedVersion).toBe(8);
    expect(r!.currentVersion).toBe(11);
    expect(r!.pending.map((p) => p.version)).toEqual([9, 10, 11]);
    expect(r!.recommendation).toBe('required');
  });

  it('uses highest severity for recommendation regardless of order', () => {
    const r = resolveSeedUpgrade({
      seedManifestVersion: 9,
      currentManifestVersion: 11,
      changelog: [entry(10, 'recommended'), entry(11, 'optional')],
    });
    expect(r!.recommendation).toBe('recommended');
  });

  it('ignores entries at or below installed version', () => {
    const r = resolveSeedUpgrade({
      seedManifestVersion: 9,
      currentManifestVersion: 10,
      changelog: [entry(9, 'required'), entry(10, 'optional')],
    });
    expect(r!.pending.map((p) => p.version)).toEqual([10]);
    expect(r!.recommendation).toBe('optional');
  });
});
