import { getPasswordStrengthError } from './password.util';

describe('getPasswordStrengthError', () => {
  it('accepts password with 8+ chars, upper/lower/digit (symbol optional)', () => {
    expect(getPasswordStrengthError('Abcdef12')).toBeNull();
    expect(getPasswordStrengthError('Abcd1234')).toBeNull();
    expect(getPasswordStrengthError('Abcd1234!@#')).toBeNull();
  });

  it('rejects too short password', () => {
    expect(getPasswordStrengthError('Ab1')).not.toBeNull();
    expect(getPasswordStrengthError('Abcd12')).not.toBeNull();
  });

  it('rejects missing uppercase / lowercase / digit', () => {
    expect(getPasswordStrengthError('abcdef12')).not.toBeNull();
    expect(getPasswordStrengthError('ABCDEF12')).not.toBeNull();
    expect(getPasswordStrengthError('Abcdefgh')).not.toBeNull();
  });

  it('rejects empty or non-string input', () => {
    expect(getPasswordStrengthError('')).not.toBeNull();
    expect(getPasswordStrengthError(undefined as unknown as string)).not.toBeNull();
  });
});
