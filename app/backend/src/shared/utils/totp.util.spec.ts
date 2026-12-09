import {
  base32Decode,
  base32Encode,
  buildOtpauthUrl,
  generateHotp,
  generateTotp,
  generateTotpSecret,
  verifyTotp,
} from './totp.util';

describe('totp.util', () => {
  describe('RFC 4226 HOTP 测试向量（SHA1, 6 位）', () => {
    // 密钥：ASCII "12345678901234567890"（RFC 4226 附录 D）
    const key = Buffer.from('12345678901234567890', 'ascii');
    const vectors: Array<[number, string]> = [
      [0, '755224'],
      [1, '287082'],
      [2, '359152'],
      [3, '969429'],
      [4, '338314'],
      [5, '254676'],
      [6, '287922'],
      [7, '162583'],
      [8, '399871'],
      [9, '520489'],
    ];

    it.each(vectors)('counter=%i → %s', (counter, expected) => {
      expect(generateHotp(key, counter, 6)).toBe(expected);
    });
  });

  describe('base32 编解码', () => {
    it('round-trips arbitrary bytes', () => {
      const input = Buffer.from([0x00, 0x01, 0x7f, 0x80, 0xff, 0x2b, 0x3a, 0x11, 0x99, 0x42]);
      expect(base32Decode(base32Encode(input))).toEqual(input);
    });

    it('encodes the RFC 6238 secret as the expected base32 string', () => {
      const secret = base32Encode(Buffer.from('12345678901234567890', 'ascii'));
      expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    });

    it('decodes ignoring padding, case, and whitespace', () => {
      expect(
        base32Decode('gezdgnbvgy3tqojqgezdgnbvgy3tqojq======').toString('ascii'),
      ).toBe('12345678901234567890');
    });
  });

  describe('generateTotpSecret', () => {
    it('returns a 32-char base32 secret decodable to 20 bytes', () => {
      const secret = generateTotpSecret();
      expect(secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(base32Decode(secret).length).toBe(20);
    });

    it('produces distinct secrets across calls', () => {
      expect(generateTotpSecret()).not.toBe(generateTotpSecret());
    });
  });

  describe('buildOtpauthUrl', () => {
    it('builds a Google Authenticator compatible URI', () => {
      const url = buildOtpauthUrl('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 'user@example.com', 'Seagull');
      expect(url).toContain('otpauth://totp/');
      expect(url).toContain('secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
      expect(url).toContain('issuer=Seagull');
      expect(url).toContain('algorithm=SHA1');
      expect(url).toContain('digits=6');
      expect(url).toContain('period=30');
    });
  });

  describe('TOTP 校验（RFC 6238 步长 30s）', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890', 'ascii'));

    it('computes TOTP from a known timestamp using the counter', () => {
      // RFC 6238：time=59s → counter=1 → HOTP 287082
      expect(generateTotp(secret, 59 * 1000, 6)).toBe('287082');
    });

    it('accepts the current counter and ±1 window, rejects beyond', () => {
      const nowMs = 1_700_000_000_000;
      const step = 30 * 1000;
      const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(nowMs);
      try {
        const current = generateTotp(secret, nowMs, 6);
        const next = generateTotp(secret, nowMs + step, 6);
        const prev = generateTotp(secret, nowMs - step, 6);
        const far = generateTotp(secret, nowMs + 2 * step, 6);

        expect(verifyTotp(secret, current, { window: 1 })).toBe(true);
        expect(verifyTotp(secret, next, { window: 1 })).toBe(true);
        expect(verifyTotp(secret, prev, { window: 1 })).toBe(true);
        expect(verifyTotp(secret, far, { window: 1 })).toBe(false);
      } finally {
        dateNowSpy.mockRestore();
      }
    });

    it('rejects non-6-digit input', () => {
      expect(verifyTotp(secret, '12345', { window: 1 })).toBe(false);
      expect(verifyTotp(secret, 'abcdef', { window: 1 })).toBe(false);
      expect(verifyTotp(secret, '', { window: 1 })).toBe(false);
    });

    it('throws on invalid base32 secret', () => {
      expect(() => verifyTotp('0', '123456', { window: 1 })).toThrow();
    });
  });
});
