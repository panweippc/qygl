// 等保三级口令策略：口令有效期、到期前提醒、历史口令不可复用
import { verifyPassword } from './security.js';

// 口令有效期（天），默认 90 天，可通过环境变量覆盖
export const PASSWORD_MAX_AGE_DAYS = Math.max(1, Number(process.env.PASSWORD_MAX_AGE_DAYS || 90));
// 到期前提醒阈值（天）
export const PASSWORD_WARN_DAYS = 5;
// 历史口令不可复用的最近次数
export const PASSWORD_HISTORY_LIMIT = 5;

/**
 * 计算口令有效期状态。
 * - password_changed_at 为 NULL（存量账号）视为不过期，避免升级后锁死生产账号。
 * - 返回 { expired, expiringSoon, daysLeft }，daysLeft 为距过期的天数（<=0 表示已过期）。
 */
export function evaluatePasswordAge(passwordChangedAt) {
  if (!passwordChangedAt) return { expired: false, expiringSoon: false, daysLeft: null };
  const changed = new Date(String(passwordChangedAt).replace(' ', 'T'));
  if (isNaN(changed.getTime())) return { expired: false, expiringSoon: false, daysLeft: null };
  const elapsedDays = (Date.now() - changed.getTime()) / (24 * 60 * 60 * 1000);
  const daysLeft = Math.floor(PASSWORD_MAX_AGE_DAYS - elapsedDays);
  return {
    expired: daysLeft <= 0,
    expiringSoon: daysLeft > 0 && daysLeft <= PASSWORD_WARN_DAYS,
    daysLeft
  };
}

/**
 * 检查新口令是否命中最近 N 次历史口令或当前口令。
 * @param {object} pool 数据库连接池
 * @param {string} username 登录账号
 * @param {string} plainPassword 待校验的明文新口令
 * @param {string} [currentHash] 当前 users.password 哈希（可选，避免重复查询）
 */
export async function isInPasswordHistory(pool, username, plainPassword, currentHash) {
  try {
    // LIMIT 只用代码内安全常量，不可用 ? 占位符（mysql2 预编译语句会报 Incorrect arguments）
    const [hist] = await pool.execute(
      `SELECT passwordHash FROM password_history WHERE username = ? ORDER BY id DESC LIMIT ${PASSWORD_HISTORY_LIMIT}`,
      [username]
    );
    for (const row of hist) {
      if (row.passwordHash && await verifyPassword(plainPassword, row.passwordHash)) return true;
    }
    let curr = currentHash;
    if (!curr) {
      const [u] = await pool.execute('SELECT password FROM users WHERE username = ?', [username]);
      curr = u[0]?.password;
    }
    if (curr && await verifyPassword(plainPassword, curr)) return true;
  } catch (e) {
    // 表不存在等异常：降级为不阻断，避免改密主流程失败
    console.error('历史口令校验异常:', e.message);
  }
  return false;
}

/**
 * 归档旧口令哈希到 password_history，并裁剪只保留最近 N 条。
 * 在「更新 users.password 之前」调用，传入被替换掉的旧哈希。
 */
export async function archiveOldPassword(pool, username, oldHash) {
  if (!oldHash) return;
  try {
    await pool.execute(
      'INSERT INTO password_history (username, passwordHash, createdAt) VALUES (?, ?, NOW())',
      [username, oldHash]
    );
    // 保留最近 N 条，删除更早的（先查超出的 id，再按主键删除，规避 LIMIT offset 参数化限制）
    const [rows] = await pool.execute(
      `SELECT id FROM password_history WHERE username = ? ORDER BY id DESC LIMIT 100000 OFFSET ${PASSWORD_HISTORY_LIMIT}`,
      [username]
    );
    if (rows.length > 0) {
      const ids = rows.map(r => r.id);
      await pool.execute(`DELETE FROM password_history WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    }
  } catch (e) {
    console.error('归档历史口令异常:', e.message);
  }
}
