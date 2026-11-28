export const PASSWORD_STRENGTH_ERROR = '密码需至少 8 位，且包含大写字母、小写字母和数字（符号可选）';

export function validatePasswordStrength(password: string): string | null {
  const ok =
    password.length >= 8 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /[0-9]/.test(password);
  return ok ? null : PASSWORD_STRENGTH_ERROR;
}

const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*()-_=+';
const ALL = LOWER + UPPER + DIGITS + SYMBOLS;

function pick(set: string): string {
  return set.charAt(Math.floor(Math.random() * set.length));
}

/**
 * 生成符合强度规则的随机密码：至少 8 位，含大小写字母与数字，符号可选。
 */
export function generateRandomPassword(length = 12): string {
  const safeLength = Math.max(8, Math.floor(length));
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS)];
  while (chars.length < safeLength) {
    chars.push(pick(ALL));
  }
  // Fisher–Yates 洗牌，避免首三个字符固定为 lower/upper/digit
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
