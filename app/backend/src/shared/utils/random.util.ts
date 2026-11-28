import * as crypto from 'crypto';

/** 邀请码字母表：排除易混淆字符（0/O、1/I/L 等）。 */
const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * 生成随机邀请码（默认 16 位，要求 ≥10 位）。
 * 使用 crypto 随机源，避免 Math.random 可预测性。
 */
export function generateInviteCode(length: number = 16): string {
  const safeLength = Math.max(10, Math.floor(length));
  const bytes = crypto.randomBytes(safeLength);
  let code = '';
  for (let i = 0; i < safeLength; i += 1) {
    code += INVITE_CODE_ALPHABET[bytes[i] % INVITE_CODE_ALPHABET.length];
  }
  return code;
}
