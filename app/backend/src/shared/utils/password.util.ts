import * as crypto from 'crypto';

const SALT_LENGTH = 16;
const KEY_LENGTH = 64;
const ITERATIONS = 10000;

/**
 * 密码哈希
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

/**
 * 验证密码
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hash] = storedHash.split(':');
  const verifyHash = crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, 'sha512').toString('hex');
  return hash === verifyHash;
}

/**
 * 生成随机Token
 */
export function generateToken(length: number = 32): string {
  return crypto.randomBytes(length).toString('hex');
}

/**
 * 生成短码
 */
export function generateShortCode(chars: string, length: number): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * 密码强度校验：至少 8 位，且包含大写字母、小写字母、数字（符号可选）。
 * 返回错误文案；通过返回 null。
 */
export function getPasswordStrengthError(password: string): string | null {
  const value = String(password || '');
  const ok =
    value.length >= 8 &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /[0-9]/.test(value);
  return ok ? null : '密码需至少 8 位，且包含大写字母、小写字母和数字（符号可选）';
}

export default {
  hashPassword,
  verifyPassword,
  generateToken,
  generateShortCode,
  getPasswordStrengthError,
};
