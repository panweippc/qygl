/**
 * 字段级加密工具（等保三级敏感数据保护）
 * 用途：对 employees 表中不参与查询的高敏感字段（身份证号/联系地址/紧急联系人/紧急联系电话）
 *       做 AES-256-GCM 加密存储，读取时解密，兼容存量明文（带 enc:v1: 前缀才解密）。
 * 说明：
 *   - 密钥优先取 BACKUP_ENCRYPT_KEY（部署机已配置），缺省回退 JWT_SECRET，经 SHA-256 派生 32 字节；
 *     不引入新的必需环境变量，也不使用固定弱密钥。
 *   - phone 字段参与全局搜索（e.phone LIKE ?），不做加密，仍沿用 C1 脱敏策略。
 *   - 加密格式为 "enc:v1:" + base64(iv:authTag:ciphertext)，确定性前缀便于识别与平滑迁移存量明文。
 */
import crypto from 'crypto';
import 'dotenv/config';

const PREFIX = 'enc:v1:';

function deriveKey() {
  const seed = process.env.BACKUP_ENCRYPT_KEY || process.env.JWT_SECRET || '';
  if (!seed) {
    // 无可用密钥时仅返回 null，由调用方决定降级（避免用固定常量加密造成伪加密）
    return null;
  }
  return crypto.createHash('sha256').update('qygl-field-crypto:' + seed).digest();
}

/** 判断是否已加密 */
export const isEncrypted = (v) => typeof v === 'string' && v.startsWith(PREFIX);

/** 加密单个字段；空值或已加密或密钥缺失时原样返回 */
export function encryptField(value) {
  if (value === null || value === undefined || value === '') return value ?? '';
  const s = String(value);
  if (isEncrypted(s)) return s;
  const key = deriveKey();
  if (!key) return s;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(s, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, enc]).toString('base64');
}

/** 解密单个字段；非 enc:v1: 前缀（存量明文）或密钥缺失时原样返回 */
export function decryptField(value) {
  if (!isEncrypted(value)) return value;
  const key = deriveKey();
  if (!key) return value;
  try {
    const raw = Buffer.from(String(value).slice(PREFIX.length), 'base64');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const enc = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch (e) {
    // 密文损坏/密钥变更：返回空串而非暴露密文，避免页面显示乱码密文
    return '';
  }
}

/** 对整行对象的指定字段批量加密 */
export function encryptFields(row, fields) {
  if (!row) return row;
  const out = { ...row };
  for (const f of fields) if (out[f] !== undefined && out[f] !== null && out[f] !== '') out[f] = encryptField(out[f]);
  return out;
}

/** 对整行对象的指定字段批量解密（用于脱敏/导出前还原明文） */
export function decryptFields(row, fields) {
  if (!row) return row;
  const out = { ...row };
  for (const f of fields) if (isEncrypted(out[f])) out[f] = decryptField(out[f]);
  return out;
}

export const SENSITIVE_FIELDS = ['idCard', 'address', 'emergencyContact', 'emergencyPhone'];
