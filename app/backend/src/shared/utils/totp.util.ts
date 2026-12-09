import * as crypto from 'crypto';

/**
 * TOTP（RFC 6238 / RFC 4226）实现，仅依赖 Node 内置 crypto（零新后端依赖）。
 *
 * - 密钥：默认 20 随机字节 → base32（RFC 4648，无 padding，大写）。
 * - 校验：counter = floor(unixSeconds / 30) → 8 字节 big-endian → HMAC-SHA1 → 动态截断 → 6 位十进制。
 * - 容差：默认 ±1 窗口（30s），降低客户端时间漂移误报。
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const DEFAULT_STEP_SECONDS = 30;
const DEFAULT_DIGITS = 6;
const DEFAULT_WINDOW = 1;
const HMAC_ALGORITHM = 'sha1';

/**
 * base32 编码（RFC 4648，无 padding，大写）。
 */
export function base32Encode(input: Buffer): string {
  const bytes = input || Buffer.alloc(0);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < bytes.length; i += 1) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

/**
 * base32 解码（忽略大小写、padding 与空白）。
 */
export function base32Decode(input: string): Buffer {
  const clean = String(input || '')
    .toUpperCase()
    .replace(/=+$/, '')
    .replace(/\s+/g, '');

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const index = BASE32_ALPHABET.indexOf(clean[i]);
    if (index === -1) {
      throw new Error(`Invalid base32 character: ${clean[i]}`);
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * 生成 TOTP 密钥（默认 20 字节 → 32 位 base32）。
 */
export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(crypto.randomBytes(Math.max(1, Math.floor(byteLength))));
}

/**
 * 生成 Google Authenticator 兼容的 otpauth:// URI。
 */
export function buildOtpauthUrl(
  secret: string,
  account: string,
  issuer = 'Seagull',
): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const params = [
    `secret=${encodeURIComponent(secret)}`,
    `issuer=${encodeURIComponent(issuer)}`,
    `algorithm=SHA1`,
    `digits=${DEFAULT_DIGITS}`,
    `period=${DEFAULT_STEP_SECONDS}`,
  ].join('&');
  return `otpauth://totp/${label}?${params}`;
}

/**
 * HOTP（RFC 4226）：给定密钥（原始字节）与计数器，返回指定位数的一次性密码。
 */
export function generateHotp(key: Buffer, counter: number, digits = DEFAULT_DIGITS): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(Math.max(0, Math.floor(counter))));
  const hmac = crypto.createHmac(HMAC_ALGORITHM, key).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const otp = binary % 10 ** digits;
  return otp.toString().padStart(digits, '0');
}

/**
 * 计算指定时间戳对应的 TOTP 码（secret 为 base32 字符串）。
 */
export function generateTotp(
  secret: string,
  timestampMs = Date.now(),
  digits = DEFAULT_DIGITS,
): string {
  const counter = Math.floor(Math.floor(timestampMs / 1000) / DEFAULT_STEP_SECONDS);
  return generateHotp(base32Decode(secret), counter, digits);
}

/**
 * 校验 6 位 TOTP 码，允许前后各 `window` 个时间窗口。
 */
export function verifyTotp(
  secret: string,
  code: string,
  options: { window?: number } = {},
): boolean {
  const normalizedCode = String(code || '').trim();
  if (!/^\d{6}$/.test(normalizedCode)) {
    return false;
  }

  const key = base32Decode(secret);
  const window = Math.max(0, Math.floor(options.window ?? DEFAULT_WINDOW));
  const counter = Math.floor(Math.floor(Date.now() / 1000) / DEFAULT_STEP_SECONDS);

  for (let offset = -window; offset <= window; offset += 1) {
    if (generateHotp(key, counter + offset, DEFAULT_DIGITS) === normalizedCode) {
      return true;
    }
  }
  return false;
}
